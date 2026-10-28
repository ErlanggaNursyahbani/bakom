"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { DatePicker, type DayKind } from "@/components/ui/DatePicker";
import { cn } from "@/lib/cn";
import type { EditionDay } from "@/lib/queries/editions";
import { hrefWith, rangeLabel, resolveRange, shiftRange, type RangeState } from "@/lib/range";
import { runningAsOf, runningNote, type Running } from "@/lib/running";

export interface EditionOption extends EditionDay {
  /** Three PDFs published and every source in the windows (listCompleteDays): "Edisi lengkap" in the calendar. */
  complete: boolean;
}

/**
 * Optional navigation override (OLR build): `navigate` replaces router.push so the shell can show the new date at
 * once and start its data call; `pending` is the selection being navigated to (the picker shows it until the URL
 * catches up). Production leaves it unset: plain router.push.
 */
export const EditionNavContext = createContext<{
  navigate: (href: string, next: RangeState) => void;
  pending: URLSearchParams | null;
} | null>(null);

const arrowBtn =
  "inline-flex w-10 shrink-0 items-center justify-center text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line disabled:pointer-events-none disabled:opacity-50";

/**
 * Date chooser in the top bar: prev/next arrows around a trigger that opens the calendar. The selection lives
 * in the URL (lib/range): no param = latest edition, ?d= one edition, ?r=3d|7d|30d or ?from&to a range.
 * Arrows step one edition in day mode and shift the whole window in range mode. `editions` is newest first.
 * The running edition (dated tomorrow until its 07.00 freeze, lib/running) reads "Hari ini · berjalan".
 */
export function EditionPicker({
  editions,
  running = null,
  onNavigate,
  className,
}: {
  editions: EditionOption[];
  running?: Running | null;
  onNavigate?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const nav = useContext(EditionNavContext);
  const urlSearch = useSearchParams();
  const search = nav?.pending ?? urlSearch;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const days = useMemo(() => new Map<string, DayKind>(editions.map((e) => [e.date, e.complete ? "complete" : "auto"])), [editions]);

  if (editions.length === 0) {
    return <span className="text-sm text-fg-subtle">Belum ada edisi</span>;
  }

  const latest = editions[0].date;
  const bounds = { first: editions[editions.length - 1].date, latest };
  const state = resolveRange(search, [...days.keys()], bounds);

  let older: RangeState | null;
  let newer: RangeState | null;
  if (state.mode === "day") {
    const i = editions.findIndex((e) => e.date === state.date);
    const at = (j: number): RangeState | null => (editions[j] ? { mode: "day", date: editions[j].date } : null);
    [older, newer] = [at(i + 1), at(i - 1)];
  } else {
    [older, newer] = [shiftRange(state, -1, bounds), shiftRange(state, 1, bounds)];
  }
  const unit = state.mode === "day" ? "Edisi" : "Rentang";
  const label = (s: RangeState) => (s.mode === "day" && s.date === running?.date ? "Hari ini · berjalan" : rangeLabel(s));
  const live = state.mode === "day" && running?.date === state.date ? running : null;

  const go = (next: RangeState) => {
    setOpen(false);
    const href = hrefWith(pathname, search, next, latest);
    if (nav) nav.navigate(href, next);
    else router.push(href);
    onNavigate?.();
  };

  return (
    <div
      className={cn(
        "inline-flex h-10 max-w-full min-w-0 items-stretch overflow-hidden rounded-[var(--radius-md)] border border-accent-line bg-surface text-fg shadow-1",
        className,
      )}
    >
      <button
        type="button"
        disabled={!older}
        onClick={() => older && go(older)}
        aria-label={older ? `${unit} sebelumnya, ${label(older)}` : `Tidak ada ${unit.toLowerCase()} sebelumnya`}
        className={cn(arrowBtn, "border-r border-line")}
      >
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={live ? `${runningAsOf(live)}, ${runningNote(live)}` : undefined}
        className="inline-flex min-w-0 flex-1 items-center gap-2 px-3 font-display text-sm font-bold transition-colors duration-[var(--dur-fast)] hover:bg-sunken active:bg-line"
      >
        <CalendarDays aria-hidden className="size-4 shrink-0 text-accent-fg" />
        <span className="sr-only">{state.mode === "day" ? "Edisi" : "Periode"}</span>
        <span className={cn("truncate", !live && "num")}>{label(state)}</span>
        {live ? (
          <>
            <span className="meta hidden whitespace-nowrap lg:inline xl:hidden">{runningAsOf(live)}</span>
            <span className="sr-only">
              , {runningAsOf(live)}, {runningNote(live)}
            </span>
          </>
        ) : (
          state.mode === "day" && state.date === latest && <Chip>Terbaru</Chip>
        )}
      </button>
      <button
        type="button"
        disabled={!newer}
        onClick={() => newer && go(newer)}
        aria-label={newer ? `${unit} berikutnya, ${label(newer)}` : `Tidak ada ${unit.toLowerCase()} berikutnya`}
        className={cn(arrowBtn, "border-l border-line")}
      >
        <ChevronRight aria-hidden className="size-4" />
      </button>
      <DatePicker
        open={open}
        onClose={() => setOpen(false)}
        days={days}
        value={state}
        latest={latest}
        running={running}
        onChange={go}
        anchorRef={trigger}
      />
    </div>
  );
}
