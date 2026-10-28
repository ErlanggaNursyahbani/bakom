"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { notFound, useRouter } from "next/navigation";
import { loginHref } from "./core";
import { olrPost } from "./olrPost";
import { markWaiting, peek, revalidate, subscribe } from "./cache";

export { clearOlrCache, invalidateOlr, prefetchOlr } from "./cache";

export interface OlrResult<T> {
  /** The payload for `path`, or the previous path's payload while the new one loads (no layout jump); undefined on first load. */
  data: T | undefined;
  /** No payload for `path` yet and a request for it is in flight (`data` is undefined or the previous path's). */
  loading: boolean;
  /** Any request for `path` is in flight, including a background refetch of cached data. */
  isValidating: boolean;
  /** `data` belongs to the previous path while `path` loads (the shell dims the page meanwhile). */
  isStale: boolean;
  /** Last error message for `path` (data, if any, is the previous payload). */
  error: string | null;
  reload: () => void;
}

/**
 * One GET per page view: `useOlr<OlrX>("/api/olr/x?d=…")`. Pass null to wait. Cached payloads (memory, then the
 * tab's sessionStorage) show at once and are refetched in the background when older than 30 s. 401 → /login?next=…;
 * 403/404 → the not-found page (same as requireCapability/notFound on the server pages).
 */
export function useOlr<T>(path: string | null): OlrResult<T> {
  const router = useRouter();
  const entry = useSyncExternalStore(subscribe, () => (path ? peek(path) : undefined), () => undefined);
  const [last, setLast] = useState<T | undefined>(undefined);
  const data = entry?.data as T | undefined;
  if (data !== undefined && data !== last) setLast(data);

  // Runs on mount / path change (revalidate skips a fresh entry) and again after invalidateOlr() zeroes `at`.
  const invalidated = entry?.at === 0 && !entry.inflight;
  useEffect(() => {
    if (path) void revalidate(path);
  }, [path, invalidated]);

  const validating = !!path && (!entry || !!entry.inflight);
  const waiting = validating && data === undefined;
  const stale = waiting && last !== undefined;
  useEffect(() => (waiting ? markWaiting(stale) : undefined), [waiting, stale]);

  const status = entry?.status;
  useEffect(() => {
    if (status === 401) router.replace(loginHref());
  }, [status, router]);
  if (status === 403 || status === 404) notFound();

  return {
    data: data ?? last,
    loading: waiting,
    isValidating: validating,
    isStale: stale,
    error: entry?.error ?? null,
    reload: () => path && void revalidate(path, true),
  };
}

/**
 * Audit a view of `page` (with `meta`) once per shown view, for pages whose production twin calls auditView().
 * GET payloads must not audit (they are prefetched); this posts /api/olr/actions/audit-view when the page shows.
 * Pass null to skip (e.g. until the payload has arrived).
 */
export function useOlrAuditView(page: string | null, meta?: Record<string, string | number>): void {
  const body = page ? JSON.stringify({ page, meta }) : null;
  useEffect(() => {
    if (body) olrPost("/api/olr/actions/audit-view", JSON.parse(body)).catch(() => null);
  }, [body]);
}
