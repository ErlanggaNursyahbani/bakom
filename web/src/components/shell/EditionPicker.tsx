"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { DatePicker, type DayKind } from "@/components/ui/DatePicker";
import { cn } from "@/lib/cn";
import { hrefWith, rangeLabel, resolveRange, shiftRange, type RangeState } from "@/lib/range";

export interface EditionOption {
  date: string;
  kind: DayKind;
}

const arrowBtn =
  "inline-flex w-10 shrink-0 items-center justify-center text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line disabled:pointer-events-none disabled:opacity-50";

/**
 * Date chooser in the top bar: prev/next arrows around a trigger that opens the calendar. The selection lives
 * in the URL (lib/range): no param = latest edition, ?d= one edition, ?r=3d|7d|30d or ?from&to a range.
 * Arrows step one edition in day mode and shift the whole window in range mode. `editions` is newest first.
 */
export function EditionPicker({
  editions,
  onNavigate,
  className,
}: {
  editions: EditionOption[];
  onNavigate?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const days = useMemo(() => new Map(editions.map((e) => [e.date, e.kind])), [editions]);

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

  const go = (next: RangeState) => {
    setOpen(false);
    router.push(hrefWith(pathname, search, next, latest));
    onNavigate?.();
  };

  return (
    <div
      className={cn(
        "inline-flex h-10 max-w-full min-w-0 items-stretch overflow-hidden rounded-[var(--radius-md)] border border-line-strong bg-surface text-fg shadow-1",
        className,
      )}
    >
      <button
        type="button"
        disabled={!older}
        onClick={() => older && go(older)}
        aria-label={older ? `${unit} sebelumnya, ${rangeLabel(older)}` : `Tidak ada ${unit.toLowerCase()} sebelumnya`}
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
        className="inline-flex min-w-0 flex-1 items-center gap-2 px-3 text-sm font-semibold transition-colors duration-[var(--dur-fast)] hover:bg-sunken active:bg-line"
      >
        <CalendarDays aria-hidden className="size-4 shrink-0 text-fg-subtle" />
        <span className="sr-only">{state.mode === "day" ? "Edisi" : "Periode"}</span>
        <span className="num truncate">{rangeLabel(state)}</span>
        {state.mode === "day" && state.date === latest && <Chip>Terbaru</Chip>}
      </button>
      <button
        type="button"
        disabled={!newer}
        onClick={() => newer && go(newer)}
        aria-label={newer ? `${unit} berikutnya, ${rangeLabel(newer)}` : `Tidak ada ${unit.toLowerCase()} berikutnya`}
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
        onChange={go}
        anchorRef={trigger}
      />
    </div>
  );
}
