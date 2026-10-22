"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { ADMIN_NAV, PRODUCT_NAV, SYSTEM_NAV } from "@/lib/nav";

export const OPEN_PALETTE_EVENT = "bakom:open-palette";

interface Hit {
  type: string;
  label: string;
  sublabel?: string;
  href: string;
}

/**
 * Ctrl/Cmd+K palette. Skeleton: menus + server search (/api/search) over issues, officials,
 * institutions and programs. Feature agents extend /api/search, not this component.
 */
export function CommandPalette({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (res.ok) setHits(((await res.json()) as { data: Hit[] }).data);
      } catch {
        /* aborted or offline: keep menu results only */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
      setLoading(false);
    };
  }, [q]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const menus = [...PRODUCT_NAV, ...SYSTEM_NAV, ...(isAdmin ? ADMIN_NAV : [])]
      .filter((n) => !term || [n.label, n.section, n.question].some((t) => t.toLowerCase().includes(term)))
      .map((n) => ({ type: "Menu", label: n.label, sublabel: n.question, href: n.href }));
    return term.length >= 2 ? [...menus, ...hits] : menus;
  }, [q, hits, isAdmin]);

  const close = () => {
    setOpen(false);
    setQ("");
    setHits([]);
    setCursor(0);
  };
  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    close();
    router.push(hit.href);
  };

  return (
    <Dialog open={open} onClose={close} title="Cari" className="max-w-xl">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
        <input
          autoFocus
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length ? optionId(cursor) : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(0);
            if (e.target.value.trim().length < 2) setHits([]);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor((c) => Math.min(c + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => Math.max(c - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(results[cursor]);
            }
          }}
          placeholder="Cari isu, tokoh, K/L, program, menu…"
          aria-label="Kata kunci"
          className="h-11 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface pr-3 pl-9 text-base text-fg"
        />
      </div>
      {results.length === 0 && (
        <p role="status" className="mt-3 px-3 py-6 text-center text-sm text-fg-subtle">
          {loading ? "Mencari…" : "Tidak ada hasil."}
        </p>
      )}
      {/* Focus stays in the input (combobox); the highlighted option is announced via aria-activedescendant. */}
      <ul id={listId} role="listbox" aria-label="Hasil" className={cn("max-h-80 overflow-y-auto", results.length > 0 && "mt-3")}>
        {results.map((r, i) => (
          <li
            key={`${r.type}-${r.href}`}
            id={optionId(i)}
            role="option"
            aria-selected={i === cursor}
            onMouseEnter={() => setCursor(i)}
            onClick={() => go(r)}
            className="cursor-pointer"
          >
            <span
              className={cn(
                "flex w-full items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-left",
                i === cursor ? "bg-sunken" : "hover:bg-sunken/60",
              )}
            >
              <span className="w-16 shrink-0 text-xs font-bold text-fg-subtle uppercase">{r.type}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-fg">{r.label}</span>
                {r.sublabel && <span className="block truncate text-xs text-fg-subtle">{r.sublabel}</span>}
              </span>
              {i === cursor && <CornerDownLeft aria-hidden className="size-4 text-fg-subtle" />}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
