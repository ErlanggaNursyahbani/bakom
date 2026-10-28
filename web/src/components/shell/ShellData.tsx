"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { ShellSnapshot } from "@/lib/queries/shell";
import { selectedEdition } from "@/lib/range";

interface ShellCtx {
  /** Edition dates, newest first. */
  dates: string[];
  cache: Record<string, ShellSnapshot>;
  load: (date: string) => void;
}

const Ctx = createContext<ShellCtx>({ dates: [], cache: {}, load: () => {} });

/**
 * Holds the shell's per-edition data (status, ticker, module signals). The server renders the latest edition;
 * other dates are fetched once from /api/shell when the picker selects them.
 */
const fetchSnapshot = (date: string) =>
  fetch(`/api/shell?d=${date}`)
    .then((r) => (r.ok ? (r.json() as Promise<{ data: ShellSnapshot }>) : Promise.reject(new Error(String(r.status)))))
    .then(({ data }) => data);

export function ShellDataProvider({
  initial,
  dates,
  fetcher = fetchSnapshot,
  children,
}: {
  initial: ShellSnapshot | null;
  dates: string[];
  /** Loads another date's snapshot (OLR build: /api/olr/shell, which also refreshes the rest of the shell). */
  fetcher?: (date: string) => Promise<ShellSnapshot>;
  children: ReactNode;
}) {
  const [cache, setCache] = useState<Record<string, ShellSnapshot>>(() => (initial ? { [initial.status.date]: initial } : {}));
  const requested = useRef(new Set(initial ? [initial.status.date] : []));
  const load = useCallback(
    (date: string) => {
      if (requested.current.has(date)) return;
      requested.current.add(date);
      fetcher(date)
        .then((data) => setCache((c) => ({ ...c, [date]: data })))
        .catch(() => requested.current.delete(date)); // retried on the next selection
    },
    [fetcher],
  );
  return <Ctx value={{ dates, cache, load }}>{children}</Ctx>;
}

/**
 * Shell data for the selected date. While another date loads, `snap` keeps the last loaded one (no layout jump)
 * and `loading` is true.
 */
export function useShellSnapshot(): { date: string | null; snap: ShellSnapshot | null; loading: boolean } {
  const { dates, cache, load } = useContext(Ctx);
  const search = useSearchParams();
  const date = selectedEdition(search, dates);
  const current = date ? (cache[date] ?? null) : null;
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  useEffect(() => {
    if (date) load(date);
  }, [date, load]);
  return { date, snap: current ?? last, loading: !!date && !current };
}
