"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronsUpDown, Search } from "lucide-react";
import { Delta, Pct } from "@/components/issues/parts";
import { Chip, LevelChip, VmMeter } from "@/components/ui";
import { CloseButton, useNativeDialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { DASH, NO_DATA, fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import { DEFAULT_SORT, filterIssues, nextSort, pickLevel, sortIssues, type PickIssue, type PickLevel, type SortKey, type SortState } from "./issue-picker";

function LevelPill({ level }: { level: PickLevel | null }) {
  if (level === null) return <span className="text-fg-subtle" title={NO_DATA}>{DASH}</span>;
  if (level === "pantau") return <Chip dot>Pantau</Chip>;
  return <LevelChip level={level} />;
}

const kbdCls = "inline-flex h-5 min-w-5 items-center justify-center rounded-[var(--radius-sm)] border border-line-strong bg-surface px-1 font-sans text-xs text-fg-muted";
const thCls = "px-3 py-0.5 font-display text-xs font-extrabold tracking-[0.12em] whitespace-nowrap text-fg-subtle uppercase";

/**
 * Issue input of Generate laporan: a button showing the chosen issue (name, VM, level) that opens a dialog with the
 * edition's issues as a sortable, searchable table (VM, Δ, level, berita, kontra) so they can be compared before
 * choosing. Posts the key as `name` through a hidden input. Full-screen sheet below md, ~900px dialog above.
 */
export function IssuePicker({ id, name, label, date, issues }: { id: string; name: string; label: string; date: string; issues: PickIssue[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const ref = useNativeDialog(open, () => setOpen(false));
  const search = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const titleId = useId();
  const descId = useId();

  // A new edition brings other issues: fall back to the top one.
  const selected = issues.find((i) => i.key === chosen) ?? issues[0] ?? null;
  const shown = sortIssues(filterIssues(issues, query), sort);
  const hasKontra = issues.some((i) => i.kontraPct !== null);
  const hasLevel = issues.some((i) => pickLevel(i) !== null);

  // Runs after useNativeDialog has shown/closed the dialog: focus the search on open, the trigger again on close.
  useEffect(() => {
    if (open) search.current?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const show = () => {
    setQuery("");
    setOpen(true);
  };
  const choose = (key: string) => {
    setChosen(key);
    setOpen(false);
  };
  const focusRow = (i: number) => {
    if (i < 0) search.current?.focus();
    else rowsRef.current[Math.min(i, shown.length - 1)]?.focus();
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRow(0);
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submit the surrounding form from here
      if (shown[0]) choose(shown[0].key);
    }
  };
  const onRowKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    focusRow(to);
  };

  const sortHead = (key: SortKey, children: ReactNode, cls?: string, title?: string) => {
    const on = sort.key === key;
    const Icon = !on ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    const right = key !== "name" && key !== "vm" && key !== "level";
    return (
      <th scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={cn(thCls, right ? "text-right" : "text-left", cls)}>
        <button
          type="button"
          title={title}
          onClick={() => setSort((s) => nextSort(s, key))}
          className={cn(
            "-mx-1 inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-sm)] px-1 uppercase transition-colors duration-[var(--dur-fast)] hover:text-fg",
            on && "text-accent-fg",
            right && "flex-row-reverse",
          )}
        >
          {children}
          <Icon aria-hidden className={cn("size-3.5", !on && "opacity-60")} />
        </button>
      </th>
    );
  };

  return (
    <>
      <input type="hidden" name={name} value={selected?.key ?? ""} />
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!selected}
        onClick={show}
        className={cn(
          "flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 py-1.5 text-left text-sm text-fg",
          "transition-colors duration-[var(--dur-fast)] hover:border-accent-line focus-visible:border-accent disabled:opacity-50",
        )}
      >
        <span className="sr-only">{label}: </span>
        {selected ? (
          <>
            <span className="min-w-0 flex-1 truncate font-semibold">{selected.name}</span>
            <span className="num shrink-0 text-fg-muted">VM {selected.vm === null ? DASH : fmtNumber(selected.vm, { digits: 1 })}</span>
            {pickLevel(selected) && <LevelPill level={pickLevel(selected)} />}
          </>
        ) : (
          <span className="flex-1 text-fg-subtle">Edisi ini belum punya isu</span>
        )}
        <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-fg-subtle" />
      </button>

      <dialog
        ref={ref}
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className={cn(
          "m-0 h-dvh max-h-dvh w-full max-w-full flex-col overflow-hidden bg-surface-2 p-0 text-fg open:flex",
          "md:m-auto md:h-auto md:max-h-[min(85dvh,760px)] md:w-[calc(100%-48px)] md:max-w-[900px] md:rounded-[var(--radius-lg)] md:border md:border-line-strong md:shadow-3",
          "open:animate-[rise-in_var(--dur-normal)_var(--ease-out)]",
        )}
      >
        <div className="flex items-start justify-between gap-4 px-4 pt-4 pb-3 md:px-6 md:pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-black">
              {label}
            </h2>
            <p id={descId} className="mt-1 text-sm text-fg-muted text-pretty">
              Bandingkan isu edisi {fmtDate(date)} lalu pilih satu. Berita = artikel daring di jendela edisi.
            </p>
          </div>
          <CloseButton onClick={() => setOpen(false)} />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 pb-3 md:px-6">
          <div className="relative min-w-0 flex-1 basis-60">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <label htmlFor={`${id}-cari`} className="sr-only">
              Cari isu
            </label>
            <input
              ref={search}
              id={`${id}-cari`}
              type="text"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Cari nama isu atau K/L"
              className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface pr-3 pl-9 text-sm text-fg placeholder:text-fg-subtle hover:border-accent-line focus-visible:border-accent"
            />
          </div>
          <p className="text-sm text-fg-muted" aria-live="polite">
            <span className="num font-semibold text-fg">{fmtNumber(shown.length)}</span> dari <span className="num">{fmtNumber(issues.length)}</span> isu
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Isu edisi {fmtDate(date)}; pilih baris untuk memakai isu itu</caption>
            <thead className="sticky top-0 z-10 bg-surface-2 shadow-[inset_0_-1px_0_var(--line-strong)]">
              <tr>
                {sortHead("name", "Isu", "pl-4 md:pl-6")}
                {sortHead("vm", "Viral Meter", "w-36 md:w-52")}
                {sortHead("delta", "Δ", "hidden md:table-cell", "Perubahan VM dari edisi sebelumnya")}
                {hasLevel && sortHead("level", "Level", "hidden sm:table-cell")}
                {sortHead("articles", "Berita", "hidden md:table-cell", "Artikel daring di jendela edisi")}
                {hasKontra && sortHead("kontra", "Kontra", "hidden md:table-cell pr-4 md:pr-6", "Porsi sikap kontra")}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const current = r.key === selected?.key;
                const level = pickLevel(r);
                return (
                  <tr
                    key={r.key}
                    className={cn(
                      "relative border-b border-line transition-colors duration-[var(--dur-fast)] last:border-b-0",
                      current ? "bg-accent-soft" : "hover:bg-accent-soft/60",
                    )}
                  >
                    <td className="py-2.5 pr-3 pl-4 align-middle md:pl-6">
                      {/* The name button carries the row: ::after stretches it (and its focus ring) over the whole row. */}
                      <button
                        ref={(el) => {
                          rowsRef.current[i] = el;
                        }}
                        type="button"
                        aria-current={current ? "true" : undefined}
                        onClick={() => choose(r.key)}
                        onKeyDown={(e) => onRowKey(e, i)}
                        className={cn(
                          "flex min-w-0 items-start gap-1.5 text-left outline-none",
                          "after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring",
                        )}
                      >
                        <Check aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-accent-fg", !current && "invisible")} />
                        <span className="flex min-w-0 flex-col">
                          <span className="font-semibold text-fg">{r.name}</span>
                          {r.responsibleKl.length > 0 && <span className="text-xs text-fg-subtle">{r.responsibleKl.join(" · ")}</span>}
                          <span className="mt-0.5 text-xs text-fg-subtle md:hidden">
                            <span className="num">Δ {fmtSigned(r.delta)}</span> · <span className="num">{fmtNumber(r.articles)}</span> berita
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 align-middle">
                      <VmMeter vm={r.vm} />
                      {hasLevel && level && (
                        <span className="mt-1.5 block sm:hidden">
                          <LevelPill level={level} />
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2.5 text-right align-middle md:table-cell">
                      <Delta value={r.delta} />
                    </td>
                    {hasLevel && (
                      <td className="hidden px-3 py-2.5 align-middle sm:table-cell">
                        <LevelPill level={level} />
                      </td>
                    )}
                    <td className="num hidden px-3 py-2.5 text-right align-middle md:table-cell">{fmtNumber(r.articles)}</td>
                    {hasKontra && (
                      <td className="hidden py-2.5 pr-4 pl-3 text-right align-middle md:table-cell md:pr-6">
                        <Pct value={r.kontraPct} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-fg-muted md:px-6">
              Tidak ada isu yang cocok dengan “{query.trim()}”.{" "}
              <button type="button" onClick={() => setQuery("")} className="font-semibold text-fg underline">
                Hapus pencarian
              </button>
            </p>
          )}
        </div>

        <p className="hidden items-center gap-1.5 border-t border-line px-6 py-2.5 text-xs text-fg-subtle md:flex">
          <kbd className={kbdCls}>
            <ArrowUp aria-hidden className="size-3" />
          </kbd>
          <kbd className={kbdCls}>
            <ArrowDown aria-hidden className="size-3" />
          </kbd>
          <span className="sr-only">Panah atas dan bawah</span> pindah baris · <kbd className={kbdCls}>Enter</kbd> pakai isu ·{" "}
          <kbd className={kbdCls}>Esc</kbd> tutup
        </p>
      </dialog>
    </>
  );
}
