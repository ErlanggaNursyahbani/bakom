"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { PRODUCT_NAV } from "@/lib/nav";
import { rangeQuery } from "@/lib/range";
import { useShellActions } from "./ShellActions";
import { buildCommands, SEARCH_MIN, type Command, type Hit } from "./commands";
import type { EditionOption } from "./EditionPicker";

export const OPEN_PALETTE_EVENT = "bakom:open-palette";

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
/** A modal or popover is open: number keys belong to it. */
const overlayOpen = () => !!document.querySelector('dialog[open], [role="dialog"]:not(dialog)');

/**
 * Ctrl/Cmd+K palette (toggles) and the 1–8 module hotkeys. Groups: Modul, Tanggal, Report cepat, Panduan,
 * Profiling aktor, Akun, plus "Buat report topik" from 3 characters and the server entity search (/api/search).
 */
export function CommandPalette({
  isAdmin,
  canProfile,
  canDraft,
  editions,
}: {
  isAdmin: boolean;
  canProfile: boolean;
  canDraft: boolean;
  editions: EditionOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);
  const { logout } = useShellActions();
  const logoutForm = useRef<HTMLFormElement>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  const close = () => setOpen(false);

  useEffect(() => {
    // Every opening starts empty.
    const show = () => {
      setQ("");
      setHits([]);
      setCursor(0);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) setOpen(false);
        else show();
        return;
      }
      const n = Number(e.key);
      if (open || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !Number.isInteger(n) || n < 1 || n > PRODUCT_NAV.length) return;
      if (isTyping(e.target) || overlayOpen()) return;
      router.push(`${PRODUCT_NAV[n - 1].href}${rangeQuery(search)}`);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, show);
    };
  }, [open, router, search]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < SEARCH_MIN) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (res.ok) setHits(((await res.json()) as { data: Hit[] }).data);
      } catch {
        /* aborted or offline: keep the local commands only */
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

  const results = buildCommands({ q, isAdmin, canProfile, canDraft, editions, pathname, search, hits });

  const run = (c: Command | undefined) => {
    if (!c) return;
    close();
    if (c.logout) logoutForm.current?.requestSubmit();
    else if (c.href) router.push(c.href);
  };

  return (
    <>
      <form ref={logoutForm} action={logout} hidden />
      <Dialog open={open} onClose={close} title="Cari perintah" className="max-w-xl">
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
              if (e.target.value.trim().length < SEARCH_MIN) setHits([]);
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
                run(results[cursor]);
              }
            }}
            placeholder="Ketik modul, tanggal, aktor, atau topik report…"
            aria-label="Kata kunci"
            className="h-11 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface pr-3 pl-9 text-base text-fg placeholder:text-fg-subtle"
          />
        </div>
        {results.length === 0 && (
          <p role="status" className="mt-3 px-3 py-6 text-center text-sm text-fg-subtle">
            {loading ? "Mencari…" : "Tidak ada perintah cocok."}
          </p>
        )}
        {/* Focus stays in the input (combobox); the highlighted option is announced via aria-activedescendant. */}
        <ul id={listId} role="listbox" aria-label="Perintah" className={cn("max-h-[min(420px,60dvh)] overflow-y-auto", results.length > 0 && "mt-3")}>
          {results.map((r, i) => (
            <Fragment key={`${r.group}-${r.label}-${r.href ?? ""}`}>
              {r.group !== results[i - 1]?.group && (
                <li role="presentation" className="label-caps px-3 pt-3 pb-1 first:pt-0">
                  {r.group}
                </li>
              )}
              <li id={optionId(i)} role="option" aria-selected={i === cursor} onMouseEnter={() => setCursor(i)} onClick={() => run(r)} className="cursor-pointer">
                <span
                  className={cn(
                    "flex w-full items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-left",
                    i === cursor ? "bg-accent-soft" : "hover:bg-sunken/60",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm font-semibold", r.logout ? "text-negative-fg" : "text-fg")}>{r.label}</span>
                    {r.sublabel && <span className="block truncate text-xs text-fg-subtle">{r.sublabel}</span>}
                  </span>
                  {r.hint && (
                    <kbd className="num inline-flex h-6 min-w-6 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-sunken px-1.5 text-xs text-fg-muted">
                      {r.hint}
                    </kbd>
                  )}
                  {i === cursor && <CornerDownLeft aria-hidden className="size-4 shrink-0 text-fg-subtle" />}
                </span>
              </li>
            </Fragment>
          ))}
        </ul>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-fg-subtle">
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> pilih
          </span>
          <span>
            <Kbd>Enter</Kbd> jalankan
          </span>
          <span>
            <Kbd>Ctrl/⌘ K</Kbd> buka/tutup
          </span>
          <span className="ml-auto">
            <Kbd>1</Kbd>–<Kbd>8</Kbd> pindah modul
          </span>
        </p>
      </Dialog>
    </>
  );
}

function Kbd({ children }: { children: string }) {
  return <kbd className="num inline-flex h-5 items-center rounded-[4px] border border-line bg-sunken px-1 text-xs text-fg-muted">{children}</kbd>;
}
