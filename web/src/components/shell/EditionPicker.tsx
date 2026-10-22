"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { DatePicker, type DayKind } from "@/components/ui/DatePicker";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";

export interface EditionOption {
  date: string;
  kind: DayKind;
}

const arrowBtn =
  "inline-flex w-10 shrink-0 items-center justify-center text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line disabled:pointer-events-none disabled:opacity-50";

/**
 * Edition date: prev/next arrows around a trigger that opens the calendar. The selection lives in the URL
 * as ?d=YYYY-MM-DD; the latest edition has no ?d. `editions` is newest first.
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
  const wanted = search.get("d");
  const selected = wanted && days.has(wanted) ? wanted : latest;
  const i = editions.findIndex((e) => e.date === selected);
  const older = editions[i + 1]?.date;
  const newer = editions[i - 1]?.date;
  const isLatest = selected === latest;

  const go = (date: string) => {
    setOpen(false);
    const p = new URLSearchParams(search.toString());
    if (date === latest) p.delete("d");
    else p.set("d", date);
    const qs = p.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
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
        aria-label={older ? `Edisi sebelumnya, ${fmtDate(older, "EEEE, d MMMM yyyy")}` : "Tidak ada edisi sebelumnya"}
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
        <span className="sr-only">Edisi</span>
        <span className="truncate">{fmtDate(selected, "EEEE, d MMM yyyy")}</span>
        {isLatest && <Chip>Terbaru</Chip>}
      </button>
      <button
        type="button"
        disabled={!newer}
        onClick={() => newer && go(newer)}
        aria-label={newer ? `Edisi berikutnya, ${fmtDate(newer, "EEEE, d MMMM yyyy")}` : "Tidak ada edisi berikutnya"}
        className={cn(arrowBtn, "border-l border-line")}
      >
        <ChevronRight aria-hidden className="size-4" />
      </button>
      <DatePicker
        open={open}
        onClose={() => setOpen(false)}
        days={days}
        value={selected}
        latest={latest}
        onSelect={go}
        anchorRef={trigger}
      />
    </div>
  );
}
