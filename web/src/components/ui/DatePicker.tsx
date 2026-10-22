"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtDate, todayWib } from "@/lib/format";
import { slideIn } from "@/lib/motion";
import { CloseButton, useNativeDialog } from "./Dialog";

/* ---------- Calendar model (pure; dates are 'YYYY-MM-DD' WIB days, months 'YYYY-MM') ---------- */

export type DayKind = "curated" | "pipeline";

export const WEEKDAYS = [
  ["Sen", "Senin"],
  ["Sel", "Selasa"],
  ["Rab", "Rabu"],
  ["Kam", "Kamis"],
  ["Jum", "Jumat"],
  ["Sab", "Sabtu"],
  ["Min", "Minggu"],
] as const;

const DAY_MS = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => iso(utc(d) + n * DAY_MS);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return iso(Date.UTC(y, m - 1 + n, 1)).slice(0, 7);
}

/** 0 = Monday … 6 = Sunday. */
const weekday = (d: string) => (new Date(utc(d)).getUTCDay() + 6) % 7;

/** Weeks of `month`, Monday first; cells outside the month are null. */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const length = (utc(`${addMonths(month, 1)}-01`) - utc(first)) / DAY_MS;
  const cells: (string | null)[] = [
    ...Array<null>(weekday(first)).fill(null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** Same day-of-month `n` months away, clamped to that month's length (31 Okt → 30 Nov). */
function sameDayInMonth(d: string, n: number): string {
  const month = addMonths(d.slice(0, 7), n);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const day = `${month}-${d.slice(8)}`;
  return day > last ? last : day;
}

/**
 * Where a grid key moves focus from `from`, skipping days without an edition. `enabled` is sorted ascending.
 * Arrows: ±1 day / ±1 week · Home/End: first/last enabled day of the week · PageUp/PageDown: the enabled day
 * nearest to the same date a month earlier/later. Null when the key doesn't move (no enabled day that way).
 */
export function keyTarget(key: string, from: string, enabled: readonly string[]): string | null {
  const has = (d: string) => enabled.includes(d);
  const step = (n: number) => {
    for (let d = addDays(from, n); d >= enabled[0] && d <= enabled[enabled.length - 1]; d = addDays(d, n)) {
      if (has(d)) return d;
    }
    return null;
  };
  switch (key) {
    case "ArrowLeft":
      return step(-1);
    case "ArrowRight":
      return step(1);
    case "ArrowUp":
      return step(-7);
    case "ArrowDown":
      return step(7);
    case "Home":
    case "End": {
      const monday = addDays(from, -weekday(from));
      const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter(has);
      return (key === "Home" ? week[0] : week[week.length - 1]) ?? null;
    }
    case "PageUp":
    case "PageDown": {
      const n = key === "PageUp" ? -1 : 1;
      const target = utc(sameDayInMonth(from, n));
      const side = enabled.filter((d) => (n < 0 ? d < from : d > from));
      const dist = (d: string) => Math.abs(utc(d) - target);
      return side.reduce<string | null>((best, d) => (best === null || dist(d) < dist(best) ? d : best), null);
    }
    default:
      return null;
  }
}

/* ---------- Component ---------- */

const KIND_LABEL: Record<DayKind, string> = {
  curated: "Edisi lengkap",
  pipeline: "Edisi otomatis",
};
const KIND_SR: Record<DayKind, string> = {
  curated: "edisi lengkap",
  pipeline: "edisi otomatis, hanya Viral Meter",
};
/** Below this width the picker is a bottom sheet; above it a popover under the trigger. */
const SHEET_QUERY = "(max-width: 768px)";
const POPOVER_W = 344;

function Marker({ kind, onBrand }: { kind: DayKind; onBrand?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block size-2 rounded-full",
        kind === "curated" ? (onBrand ? "bg-on-brand" : "bg-brand") : "border-[1.5px] bg-transparent",
        kind === "pipeline" && (onBrand ? "border-on-brand" : "border-fg-subtle"),
      )}
    />
  );
}

export interface DatePickerProps {
  open: boolean;
  onClose: () => void;
  /** The days that have an edition, with their kind. Every other day is disabled. */
  days: ReadonlyMap<string, DayKind>;
  value: string;
  latest: string;
  onSelect: (date: string) => void;
  /** The trigger: the desktop popover opens under it. */
  anchorRef: RefObject<HTMLElement | null>;
}

/** Edition date chooser: popover on desktop, bottom sheet ≤ 768px. Native modal <dialog> (focus trap, Esc). */
export function DatePicker({ open, onClose, days, value, latest, onSelect, anchorRef }: DatePickerProps) {
  const ref = useNativeDialog(open, onClose);

  // Runs after useNativeDialog's showModal(): place the popover, slide the sheet, focus the selected day.
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const r = anchorRef.current?.getBoundingClientRect();
    if (r) {
      el.style.setProperty("--dp-top", `${r.bottom + 8}px`);
      el.style.setProperty("--dp-left", `${Math.max(16, Math.min(r.left, window.innerWidth - POPOVER_W - 16))}px`);
    }
    if (window.matchMedia(SHEET_QUERY).matches) slideIn(el, "bottom");
    el.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus();
  }, [open, ref, anchorRef]);

  return (
    <dialog
      ref={ref}
      aria-label="Pilih tanggal edisi"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none rounded-t-[var(--radius-lg)] border border-line bg-surface p-0 text-fg shadow-3",
        // Desktop popover (POPOVER_W wide); Tailwind needs these as literal class names.
        "min-[769px]:top-[var(--dp-top)] min-[769px]:right-auto min-[769px]:bottom-auto min-[769px]:left-[var(--dp-left)] min-[769px]:w-[344px] min-[769px]:rounded-[var(--radius-lg)] min-[769px]:shadow-2",
        "min-[769px]:backdrop:bg-transparent min-[769px]:open:animate-[rise-in_var(--dur-fast)_var(--ease-out)]",
      )}
    >
      {open && <Calendar days={days} value={value} latest={latest} onSelect={onSelect} onClose={onClose} />}
    </dialog>
  );
}

function Calendar({ days, value, latest, onSelect, onClose }: Omit<DatePickerProps, "open" | "anchorRef">) {
  const enabled = useMemo(() => [...days.keys()].sort(), [days]);
  const [view, setView] = useState(value.slice(0, 7));
  const [focus, setFocus] = useState(value);
  const moved = useRef(false);
  const grid = useRef<HTMLTableElement>(null);
  const monthId = useId();
  const today = todayWib();

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus]);

  const inView = (d: string) => d.startsWith(view);
  const tabbable = inView(focus) ? focus : inView(value) ? value : enabled.find(inView);
  const minMonth = enabled[0].slice(0, 7);
  const maxMonth = enabled[enabled.length - 1].slice(0, 7);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (days.has(focus)) onSelect(focus);
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(e.key))
      return;
    e.preventDefault();
    const next = keyTarget(e.key, focus, enabled);
    if (!next) return;
    moved.current = true;
    setView(next.slice(0, 7));
    setFocus(next);
  };

  const navBtn =
    "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line disabled:pointer-events-none disabled:opacity-50";

  return (
    <div className="px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] min-[769px]:pt-4 min-[769px]:pb-4">
      <div className="mb-1 flex items-center justify-between min-[769px]:hidden">
        <p className="eyebrow">Pilih edisi</p>
        <CloseButton onClick={onClose} />
      </div>
      <div className="mb-2 flex items-center gap-1">
        <h2 id={monthId} aria-live="polite" className="mr-auto pl-1 text-md font-bold capitalize">
          {fmtDate(`${view}-01`, "MMMM yyyy")}
        </h2>
        <button
          type="button"
          onClick={() => onSelect(latest)}
          aria-label={`Edisi terbaru, ${fmtDate(latest, "EEEE, d MMMM yyyy")}`}
          className="mr-1 inline-flex h-8 items-center rounded-full border border-line-strong px-3 text-xs font-bold text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line"
        >
          Terbaru
        </button>
        <button
          type="button"
          aria-label="Bulan sebelumnya"
          disabled={view <= minMonth}
          onClick={() => setView(addMonths(view, -1))}
          className={navBtn}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          aria-label="Bulan berikutnya"
          disabled={view >= maxMonth}
          onClick={() => setView(addMonths(view, 1))}
          className={navBtn}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>

      <table ref={grid} role="grid" aria-labelledby={monthId} className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            {WEEKDAYS.map(([short, long]) => (
              <th key={short} scope="col" abbr={long} className="h-8 text-xs font-bold text-fg-subtle">
                {short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody onKeyDown={onKeyDown}>
          {monthGrid(view).map((week, w) => (
            <tr key={w}>
              {week.map((d, i) => {
                if (!d) return <td key={i} />;
                const kind = days.get(d);
                const selected = d === value;
                const isToday = d === today;
                const label = [
                  fmtDate(d, "EEEE, d MMMM yyyy"),
                  kind ? KIND_SR[kind] : "tidak ada edisi",
                  isToday && "hari ini",
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <td
                    key={d}
                    role="gridcell"
                    data-date={d}
                    tabIndex={d === tabbable ? 0 : -1}
                    aria-label={label}
                    aria-selected={kind ? selected : undefined}
                    aria-disabled={kind ? undefined : true}
                    aria-current={isToday ? "date" : undefined}
                    onFocus={() => setFocus(d)}
                    onClick={() => kind && onSelect(d)}
                    className={cn("group p-0.5 outline-none", kind ? "cursor-pointer" : "cursor-default")}
                  >
                    <span
                      className={cn(
                        "num mx-auto flex h-11 w-full max-w-11 flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] text-sm",
                        "group-focus-visible:outline-2 group-focus-visible:outline-offset-1 group-focus-visible:outline-ring",
                        "transition-colors duration-[var(--dur-fast)]",
                        !kind && "text-fg-subtle",
                        kind && !selected && "bg-sunken font-bold text-fg group-hover:bg-line group-active:bg-line-strong",
                        selected && "bg-brand font-bold text-on-brand group-hover:bg-brand-hover",
                        isToday && !selected && "ring-1 ring-line-strong ring-inset",
                      )}
                    >
                      {Number(d.slice(8))}
                      {kind ? <Marker kind={kind} onBrand={selected} /> : <span aria-hidden className="size-2" />}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-fg-muted">
        {(Object.keys(KIND_LABEL) as DayKind[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <Marker kind={k} />
            {KIND_LABEL[k]}
            {k === "pipeline" && <span className="text-fg-subtle">· Viral Meter saja</span>}
          </span>
        ))}
      </p>
    </div>
  );
}
