"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { notFound, useRouter } from "next/navigation";
import { loginHref, olrFetch } from "./core";

/**
 * In-memory cache of GET payloads keyed by URL (path + query), shared by every mounted page. An entry is fresh for
 * FRESH_MS; an older one is shown at once and refetched in the background (stale-while-revalidate).
 */
interface Entry {
  data?: unknown;
  status?: number;
  error?: string | null;
  at: number;
  inflight?: boolean;
}

const FRESH_MS = 30_000;
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const put = (key: string, e: Entry) => (cache.set(key, e), notify());

function revalidate(key: string, force = false): void {
  const e = cache.get(key);
  if (e?.inflight || (!force && e && e.data !== undefined && Date.now() - e.at < FRESH_MS)) return;
  put(key, { ...e, at: e?.at ?? 0, inflight: true });
  olrFetch("GET", key)
    .then((r) => put(key, { data: r.data ?? cache.get(key)?.data, status: r.status, error: r.error, at: Date.now() }))
    .catch(() => put(key, { ...cache.get(key), at: Date.now(), inflight: false, status: 0, error: "Server data tidak terjangkau." }));
}

/** Drop cached payloads whose URL starts with `prefix` (all with no prefix); mounted pages refetch. Call after a mutation. */
export function invalidateOlr(prefix = ""): void {
  for (const [k, e] of cache) if (k.startsWith(prefix)) cache.set(k, { ...e, at: 0 });
  notify();
}

export interface OlrResult<T> {
  /** The payload for `path`, or the previous path's payload while the new one loads (no layout jump); undefined on first load. */
  data: T | undefined;
  /** A request for `path` is in flight (first load or refetch). */
  loading: boolean;
  /** Last error message for `path` (data, if any, is the previous payload). */
  error: string | null;
  reload: () => void;
}

/**
 * One GET per page view: `useOlr<OlrX>("/api/olr/x?d=…")`. Pass null to wait. 401 → /login?next=…;
 * 403/404 → the not-found page (same as requireCapability/notFound on the server pages).
 */
export function useOlr<T>(path: string | null): OlrResult<T> {
  const router = useRouter();
  const entry = useSyncExternalStore(subscribe, () => (path ? cache.get(path) : undefined), () => undefined);
  const [last, setLast] = useState<T | undefined>(undefined);
  const data = entry?.data as T | undefined;
  if (data !== undefined && data !== last) setLast(data);

  // Runs on mount / path change (revalidate skips a fresh entry) and again after invalidateOlr() zeroes `at`.
  const invalidated = entry?.at === 0 && !entry.inflight;
  useEffect(() => {
    if (path) revalidate(path);
  }, [path, invalidated]);

  const status = entry?.status;
  useEffect(() => {
    if (status === 401) router.replace(loginHref());
  }, [status, router]);
  if (status === 403 || status === 404) notFound();

  return {
    data: data ?? last,
    loading: !!path && (!entry || !!entry.inflight),
    error: entry?.error ?? null,
    reload: () => path && revalidate(path, true),
  };
}
