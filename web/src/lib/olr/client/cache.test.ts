import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("./core", () => ({ olrFetch: fetchMock }));

import {
  PERSIST_MAX_ENTRIES,
  STORE_KEY,
  _resetForTests,
  busyState,
  cacheGeneration,
  clearOlrCache,
  fetchOlr,
  hydrateFrom,
  invalidateOlr,
  markWaiting,
  peek,
  persistTo,
  prefetchOlr,
  revalidate,
  seedOlr,
  serialize,
  type Entry,
} from "./cache";
import { warmOlrBundle } from "./prefetch";

/** A controllable olrFetch: each call returns a promise resolved by `resolve(i, result)`. */
function deferredFetch() {
  const calls: { path: string; etag?: string | null; resolve: (r: unknown) => void }[] = [];
  fetchMock.mockImplementation(
    (_m: string, path: string, _b: unknown, opts: { etag?: string | null }) =>
      new Promise((resolve) => calls.push({ path, etag: opts?.etag, resolve })),
  );
  return calls;
}
const ok = (data: unknown, etag = '"e1"') => ({ status: 200, data, error: null, etag });
const flush = () => new Promise((r) => setTimeout(r, 0));

class MemStorage {
  m = new Map<string, string>();
  quota = Infinity;
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (v.length > this.quota) throw new DOMException("full", "QuotaExceededError");
    this.m.set(k, v);
  };
  removeItem = (k: string) => void this.m.delete(k);
}

beforeEach(() => {
  _resetForTests();
  fetchMock.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("revalidate / SWR", () => {
  it("dedupes concurrent loads and skips a fresh entry", async () => {
    const calls = deferredFetch();
    void revalidate("/api/olr/a");
    void revalidate("/api/olr/a");
    expect(calls).toHaveLength(1);
    calls[0].resolve(ok({ n: 1 }));
    await flush();
    expect(peek("/api/olr/a")?.data).toEqual({ n: 1 });
    await revalidate("/api/olr/a");
    expect(calls).toHaveLength(1);
  });

  it("refetches a stale entry with If-None-Match and keeps the data on 304", async () => {
    const calls = deferredFetch();
    void revalidate("/api/olr/a");
    calls[0].resolve(ok({ n: 1 }, 'W/"x"'));
    await flush();
    invalidateOlr("/api/olr/a");
    void revalidate("/api/olr/a");
    expect(calls[1].etag).toBe('W/"x"');
    expect(peek("/api/olr/a")?.data).toEqual({ n: 1 }); // shown while refetching
    calls[1].resolve({ status: 304, data: null, error: null, etag: 'W/"x"' });
    await flush();
    const e = peek("/api/olr/a")!;
    expect(e).toMatchObject({ data: { n: 1 }, status: 200, inflight: false });
    expect(e.at).toBeGreaterThan(0);
  });

  it("a 401 clears every cached payload", async () => {
    const calls = deferredFetch();
    void revalidate("/api/olr/a");
    calls[0].resolve(ok(1));
    await flush();
    void revalidate("/api/olr/b");
    calls[1].resolve({ status: 401, data: null, error: "x", etag: null });
    await flush();
    expect(peek("/api/olr/a")).toBeUndefined();
    expect(peek("/api/olr/b")?.status).toBe(401);
  });

  it("drops a response that started before clearOlrCache (logout)", async () => {
    const calls = deferredFetch();
    void revalidate("/api/olr/a");
    clearOlrCache();
    calls[0].resolve(ok("old user"));
    await flush();
    expect(peek("/api/olr/a")).toBeUndefined();
  });

  it("fetchOlr resolves with the entry", async () => {
    fetchMock.mockResolvedValue(ok({ s: 1 }));
    expect((await fetchOlr("/api/olr/shell")).data).toEqual({ s: 1 });
  });
});

describe("prefetchOlr", () => {
  it("runs at most 2 at once, queues the rest, skips duplicates and fresh entries", async () => {
    const calls = deferredFetch();
    for (const p of ["/api/a", "/api/b", "/api/c", "/api/c", "/api/a"]) prefetchOlr(p);
    expect(calls.map((c) => c.path)).toEqual(["/api/a", "/api/b"]);
    calls[0].resolve(ok(1));
    await flush();
    await flush();
    expect(calls.map((c) => c.path)).toEqual(["/api/a", "/api/b", "/api/c"]);
    prefetchOlr("/api/a"); // fresh now
    expect(calls).toHaveLength(3);
  });

  it("priority starts at once, past a full queue", () => {
    const calls = deferredFetch();
    prefetchOlr("/api/a");
    prefetchOlr("/api/b");
    prefetchOlr("/api/c", { priority: true });
    expect(calls.map((c) => c.path)).toEqual(["/api/a", "/api/b", "/api/c"]);
  });

  it("does nothing with Save-Data", () => {
    const calls = deferredFetch();
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    prefetchOlr("/api/a");
    vi.unstubAllGlobals();
    expect(calls).toHaveLength(0);
  });

  it("joins a prefetch in flight when the page mounts", async () => {
    const calls = deferredFetch();
    prefetchOlr("/api/a");
    const mounted = revalidate("/api/a");
    expect(calls).toHaveLength(1);
    calls[0].resolve(ok(1));
    await mounted;
    expect(peek("/api/a")?.data).toBe(1);
  });
});

describe("busy signal", () => {
  it("reports skeleton (1) vs stale (2) waits", () => {
    expect(busyState()).toBe(0);
    const a = markWaiting(false);
    expect(busyState()).toBe(1);
    const b = markWaiting(true);
    expect(busyState()).toBe(2);
    b();
    expect(busyState()).toBe(1);
    a();
    expect(busyState()).toBe(0);
  });
});

describe("persistence", () => {
  const e = (data: unknown, extra: Partial<Entry> = {}): Entry => ({ data, at: 1, status: 200, ...extra });

  it("never stores /me, auth or failed responses; newest first; capped", () => {
    const rows: [string, Entry][] = [
      ["/api/olr/me", e(1)],
      ["/api/olr/login", e(1)],
      ["/api/olr/auth-mode", e(1)],
      ["/api/olr/x", e(undefined, { status: 500 })],
      ...Array.from({ length: 50 }, (_, i) => [`/api/olr/p?d=${i}`, e(i)] as [string, Entry]),
    ];
    const out = JSON.parse(serialize(rows, (k) => Number(k.split("=")[1] ?? -1))) as [string][];
    expect(out).toHaveLength(PERSIST_MAX_ENTRIES);
    expect(out[0][0]).toBe("/api/olr/p?d=49");
    expect(out.some(([k]) => /me|login|auth|\/x$/.test(k))).toBe(false);
  });

  it("skips entries past the size cap", () => {
    const big = "x".repeat(2_100_000);
    const out = JSON.parse(serialize([["/api/olr/big", e(big)], ["/api/olr/s", e(1)]], () => 0)) as [string][];
    expect(out.map(([k]) => k)).toEqual(["/api/olr/s"]);
  });

  it("round-trips through storage and survives quota errors", async () => {
    fetchMock.mockResolvedValue(ok({ v: 1 }, '"t"'));
    await revalidate("/api/olr/a");
    const s = new MemStorage();
    persistTo(s as unknown as Storage);
    _resetForTests();
    hydrateFrom(s as unknown as Storage);
    expect(peek("/api/olr/a")).toMatchObject({ data: { v: 1 }, etag: '"t"' });

    s.quota = 1;
    expect(() => persistTo(s as unknown as Storage)).not.toThrow();
    expect(s.getItem(STORE_KEY)).toBeNull();
  });

  it("ignores corrupt storage", () => {
    const s = new MemStorage();
    s.setItem(STORE_KEY, "{nope");
    expect(() => hydrateFrom(s as unknown as Storage)).not.toThrow();
  });
});

describe("seedOlr / bundle warm-up", () => {
  it("splits a bundle into per-URL entries; same ETag keeps the data object", async () => {
    const payload = { overview: { url: "/api/olr/overview", etag: 'W/"o"', data: { day: 1 } } };
    fetchMock.mockResolvedValue(ok(payload));
    await warmOlrBundle(null);
    expect(fetchMock.mock.calls[0][1]).toMatch(/^\/api\/olr\/bundle\?keys=overview,presiden,/);
    const first = peek("/api/olr/overview")!.data;
    expect(first).toEqual({ day: 1 });
    fetchMock.mockResolvedValue(ok({ overview: { ...payload.overview, data: { day: 1 } } }));
    await warmOlrBundle(null);
    expect(peek("/api/olr/overview")!.data).toBe(first);
  });

  it("does not overwrite a URL that is loading, nor seed after a logout", async () => {
    const calls = deferredFetch();
    void revalidate("/api/olr/a");
    seedOlr("/api/olr/a", "bundle", null);
    calls[0].resolve(ok("page"));
    await flush();
    expect(peek("/api/olr/a")!.data).toBe("page");
    const gen = cacheGeneration();
    clearOlrCache();
    seedOlr("/api/olr/b", "old", null, gen);
    expect(peek("/api/olr/b")).toBeUndefined();
  });
});
