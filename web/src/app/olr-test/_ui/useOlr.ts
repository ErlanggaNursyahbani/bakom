"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OlrShell } from "@/lib/olr/types";

export type OlrStatus = "loading" | "ready" | "login" | "error";

/**
 * One JSON call per view (OLR pattern): GET /api/olr/<endpoint><query>. A date change pushes ?d= into the URL and
 * fetches again without a page load; the previous payload stays on screen until the new one arrives.
 * 401 → `login`. `ms` = round trip of the last call (shown in the top bar for the speed comparison).
 */
export function useOlr<T extends { shell: OlrShell }>(endpoint: "overview" | "presiden") {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<OlrStatus>("loading");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    (query: string) => {
      const id = ++seq.current;
      const t0 = performance.now();
      fetch(`/api/olr/${endpoint}${query}`, { cache: "no-store", headers: { accept: "application/json" } })
        .then(async (r) => {
          if (id !== seq.current) return;
          if (r.status === 401) {
            setStatus("login");
            return;
          }
          const body = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
          if (id !== seq.current) return;
          if (!r.ok || !body) throw new Error(body?.error ?? `HTTP ${r.status}`);
          setMs(Math.round(performance.now() - t0));
          setData(body);
          setError(null);
          setStatus("ready");
        })
        .catch((e: unknown) => {
          if (id !== seq.current) return;
          setError(e instanceof Error ? e.message : String(e));
          setStatus((s) => (s === "ready" ? s : "error"));
        })
        .finally(() => id === seq.current && setBusy(false));
    },
    [endpoint],
  );

  // `busy` starts true, so the first call needs no setBusy (and none may run synchronously in the effect).
  useEffect(() => {
    load(window.location.search);
    const onPop = () => {
      setBusy(true);
      load(window.location.search);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [load]);

  /** Go to `href` (same page, new query) without a page load: push the URL, refetch. */
  const navigate = useCallback(
    (href: string) => {
      window.history.pushState(null, "", href);
      setBusy(true);
      load(window.location.search);
    },
    [load],
  );

  const reload = useCallback(() => {
    setBusy(true);
    load(window.location.search);
  }, [load]);

  return { data, status, busy, error, ms, navigate, reload };
}
