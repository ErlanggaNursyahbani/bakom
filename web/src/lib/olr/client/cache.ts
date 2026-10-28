/**
 * The OLR GET cache behind useOlr / prefetchOlr (no React here, so it is unit-testable): payloads keyed by URL
 * (path + query), stale-while-revalidate, conditional refetch with the payload's ETag (an unchanged payload costs a
 * 304 with no body), a prefetch queue (2 at a time) and a per-tab sessionStorage copy so a reload or a new page
 * load in the same tab paints from cache at once. Browser-only at runtime; safe to import on the server (no-ops).
 */
import { olrFetch } from "./core";
import { revive } from "./revive";

export interface Entry {
  data?: unknown;
  status?: number;
  error?: string | null;
  /** When the payload was last confirmed (0 = invalidated: refetch on next use). */
  at: number;
  inflight?: boolean;
  etag?: string | null;
}

export const FRESH_MS = 30_000;
export const PREFETCH_CONCURRENCY = 2;
const QUEUE_MAX = 32;

const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const peek = (key: string): Entry | undefined => cache.get(key);
const isFresh = (e: Entry | undefined) => !!e && e.data !== undefined && Date.now() - e.at < FRESH_MS;

/** Bumped by clearOlrCache: a response that started before it (a signed-out user's) is dropped. */
let generation = 0;
const pending = new Map<string, Promise<void>>();
const used = new Map<string, number>();

function put(key: string, e: Entry): void {
  cache.set(key, e);
  used.set(key, Date.now());
  notify();
  schedulePersist();
}

function load(key: string): Promise<void> {
  const gen = generation;
  const prev = cache.get(key);
  put(key, { ...prev, at: prev?.at ?? 0, inflight: true });
  const etag = prev?.data !== undefined ? prev.etag : undefined;
  const p = olrFetch("GET", key, undefined, { etag })
    .then((r) => {
      if (gen !== generation) return;
      const cur = cache.get(key);
      if (r.status === 304 && cur?.data !== undefined) {
        put(key, { ...cur, at: Date.now(), inflight: false, status: 200, error: null });
      } else if (r.status === 401) {
        clearOlrCache();
        put(key, { status: 401, error: r.error, at: Date.now() });
      } else {
        put(key, {
          data: r.data != null ? revive(r.data) : cur?.data,
          status: r.status,
          error: r.error,
          etag: r.data !== null ? (r.etag ?? null) : cur?.etag,
          at: Date.now(),
        });
      }
    })
    .catch(() => {
      if (gen === generation) put(key, { ...cache.get(key), at: Date.now(), inflight: false, status: 0, error: "Server data tidak terjangkau." });
    })
    .finally(() => {
      if (pending.get(key) === p) pending.delete(key);
    });
  pending.set(key, p);
  return p;
}

/** Fetch `key` unless it is fresh (or `force`); joins a request already in flight. */
export function revalidate(key: string, force = false): Promise<void> {
  const inflight = pending.get(key);
  if (inflight) return inflight;
  if (!force && isFresh(cache.get(key))) return Promise.resolve();
  return load(key);
}

/** The entry for `key` once it is fresh: from cache, else after one fetch (joins one in flight). */
export async function fetchOlr(key: string, force = false): Promise<Entry> {
  await revalidate(key, force);
  return cache.get(key) ?? { at: 0 };
}

/**
 * Store a payload that arrived some other way (the /api/olr/bundle warm-up) under its useOlr URL. Skipped while that
 * URL is loading; an unchanged payload (same ETag) only refreshes its age, so mounted pages do not re-render.
 */
export function seedOlr(key: string, data: unknown, etag: string | null, gen = generation): void {
  if (gen !== generation || pending.has(key)) return;
  const cur = cache.get(key);
  const same = cur?.data !== undefined && !!etag && cur.etag === etag;
  put(key, { data: same ? cur!.data : revive(data), etag, status: 200, error: null, at: Date.now() });
}

/** Current cache generation (changes on clearOlrCache); pass it back to seedOlr for a response that started now. */
export const cacheGeneration = () => generation;

/** Mark cached payloads whose URL starts with `prefix` (all with no prefix) stale; mounted pages refetch. */
export function invalidateOlr(prefix = ""): void {
  for (const [k, e] of cache) if (k.startsWith(prefix)) cache.set(k, { ...e, at: 0 });
  notify();
  schedulePersist();
}

/** Forget everything (logout, 401): memory, queued prefetches, the tab's sessionStorage copy. */
export function clearOlrCache(): void {
  generation++;
  cache.clear();
  used.clear();
  pending.clear();
  queue.length = 0;
  try {
    globalThis.sessionStorage?.removeItem(STORE_KEY);
  } catch {
    /* storage blocked */
  }
  notify();
}

// ---- prefetch queue ----

const queue: string[] = [];
let running = 0;

export function saveData(): boolean {
  const nav = globalThis.navigator as (Navigator & { connection?: { saveData?: boolean } }) | undefined;
  return !!nav?.connection?.saveData;
}

function pump(): void {
  while (running < PREFETCH_CONCURRENCY && queue.length > 0) {
    const key = queue.shift()!;
    if (pending.has(key) || isFresh(cache.get(key))) continue;
    running++;
    void load(key).finally(() => {
      running--;
      pump();
    });
  }
}

/**
 * Warm the cache for `path` without mounting anything (hover, idle, neighbouring dates). No-op when it is fresh, in
 * flight or already queued, or with Save-Data on. At most PREFETCH_CONCURRENCY run at once; none is cancelled.
 * `priority`: the user just asked for it (a click): start now, outside the queue.
 */
export function prefetchOlr(path: string | null | undefined, opts: { priority?: boolean } = {}): void {
  if (!path) return;
  if (opts.priority) return void revalidate(path);
  if (saveData() || pending.has(path) || isFresh(cache.get(path)) || queue.includes(path) || queue.length >= QUEUE_MAX) return;
  queue.push(path);
  pump();
}

// ---- "a page is waiting for its payload" (shell progress bar / dimming) ----

const waiting = new Map<number, boolean>();
let waitSeq = 0;

/** A mounted useOlr has no payload for its URL yet; `stale`: it shows the previous URL's payload meanwhile. */
export function markWaiting(stale: boolean): () => void {
  const id = ++waitSeq;
  waiting.set(id, stale);
  notify();
  return () => {
    waiting.delete(id);
    notify();
  };
}

/** 0 idle · 1 a page waits with nothing to show (it renders its skeleton) · 2 a page shows stale data. */
export function busyState(): 0 | 1 | 2 {
  const states = [...waiting.values()];
  return states.includes(true) ? 2 : states.length > 0 ? 1 : 0;
}

// ---- per-tab persistence (sessionStorage) ----

export const STORE_KEY = "olr:swr:v1";
export const PERSIST_MAX_ENTRIES = 40;
export const PERSIST_MAX_CHARS = 2_000_000;
/** Never written to storage: identity and auth responses, mutations. */
const NEVER_PERSIST = /^\/api\/olr\/(me|login|logout|auth-mode|actions)(?:[/?]|$)/;

type Stored = [key: string, e: { data: unknown; etag?: string | null; at: number; status?: number }];

export function persistable(key: string, e: Entry): boolean {
  return key.startsWith("/api/") && !NEVER_PERSIST.test(key) && e.data !== undefined && (e.status === undefined || (e.status >= 200 && e.status < 300));
}

/** The newest-used persistable entries that fit PERSIST_MAX_ENTRIES / PERSIST_MAX_CHARS, as a JSON string. */
export function serialize(entries: Iterable<[string, Entry]>, lastUsed: (key: string) => number): string {
  const rows = [...entries].filter(([k, e]) => persistable(k, e)).sort((a, b) => lastUsed(b[0]) - lastUsed(a[0]));
  const out: string[] = [];
  let size = 2;
  for (const [k, e] of rows) {
    if (out.length >= PERSIST_MAX_ENTRIES) break;
    const row = JSON.stringify([k, { data: e.data, etag: e.etag ?? null, at: e.at, status: e.status }] satisfies Stored);
    if (size + row.length + 1 > PERSIST_MAX_CHARS) continue; // too big next to the rest: skip it, keep trying smaller ones
    out.push(row);
    size += row.length + 1;
  }
  return `[${out.join(",")}]`;
}

/** Write the cache to `storage`; on a quota (or any) error drop the copy instead. */
export function persistTo(storage: Storage | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(STORE_KEY, serialize(cache, (k) => used.get(k) ?? 0));
  } catch {
    try {
      storage.removeItem(STORE_KEY);
    } catch {
      /* storage blocked */
    }
  }
}

/** Seed the memory cache from `storage` (entries already in memory win). Their age is kept: SWR refetches old ones. */
export function hydrateFrom(storage: Storage | undefined): void {
  let rows: Stored[] = [];
  try {
    rows = JSON.parse(storage?.getItem(STORE_KEY) ?? "[]") as Stored[];
  } catch {
    return;
  }
  if (!Array.isArray(rows)) return;
  rows.forEach(([k, e], i) => {
    if (typeof k !== "string" || !e || cache.has(k) || !persistable(k, { ...e, at: e.at })) return;
    cache.set(k, { data: revive(e.data), etag: e.etag ?? null, at: Number(e.at) || 0, status: e.status });
    used.set(k, rows.length - i); // keep the stored order (newest first) for the next write
  });
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (typeof window === "undefined" || persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistTo(sessionStorageOrUndefined());
  }, 400);
}

function sessionStorageOrUndefined(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

if (typeof window !== "undefined") hydrateFrom(sessionStorageOrUndefined());

/** Test helper: empty memory state without touching storage semantics. */
export function _resetForTests(): void {
  clearOlrCache();
  running = 0;
  waiting.clear();
}
