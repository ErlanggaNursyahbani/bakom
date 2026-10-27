"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtDate, todayWib } from "@/lib/format";
import { slideIn } from "@/lib/motion";
import { PRESETS, addDays, rangeDays, type Preset, type RangeState } from "@/lib/range";
import { runningAsOf, runningNote, type Running } from "@/lib/running";
import { CloseButton, useNativeDialog } from "./Dialog";

/* ---------- Calendar model (pure; dates are 'YYYY-MM-DD' WIB days, months 'YYYY-MM') ---------- */

/** Calendar marker: "complete" = the three PDFs are published and every source has data (listCompleteDays). */
export type DayKind = "complete" | "auto";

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
 * Where a grid key moves focus from `from`, skipping days that are not `enabled` (sorted ascending).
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

const KIND_LABEL: Record<DayKind, [string, string]> = {
  complete: ["Edisi lengkap", "3 PDF terbit, semua sumber"],
  auto: ["Edisi otomatis", "PDF atau sumber belum lengkap"],
};
const KIND_SR: Record<DayKind, string> = {
  complete: "edisi lengkap, 3 PDF terbit dan semua sumber masuk",
  auto: "edisi otomatis, PDF atau sumber belum lengkap",
};
/** Below this width the picker is a bottom sheet; above it a popover under the trigger. */
const SHEET_QUERY = "(max-width: 768px)";
const POPOVER_W = 344;
const GRID_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
const LONG = "EEEE, d MMMM yyyy";

function Marker({ kind, onBrand }: { kind: DayKind | "running"; onBrand?: boolean }) {
  // The running edition: a short bar, so it differs from the dots by shape, not colour alone.
  if (kind === "running") return <span aria-hidden className={cn("block h-1.5 w-3 rounded-full", onBrand ? "bg-on-brand" : "bg-gold-fg")} />;
  return (
    <span
      aria-hidden
      className={cn(
        "block size-2 rounded-full",
        kind === "complete" ? (onBrand ? "bg-on-brand" : "bg-brand") : "border-[1.5px] bg-transparent",
        kind === "auto" && (onBrand ? "border-on-brand" : "border-fg-subtle"),
      )}
    />
  );
}

export interface DatePickerProps {
  open: boolean;
  onClose: () => void;
  /** The days that have an edition, with their kind. Single days can only be these; ranges may span gaps. */
  days: ReadonlyMap<string, DayKind>;
  /** The current selection: one edition day or a range (see lib/range). */
  value: RangeState;
  latest: string;
  /** The edition still collecting (lib/running), marked "sedang berjalan". */
  running?: Running | null;
  onChange: (next: RangeState) => void;
  /** The trigger: the desktop popover opens under it. */
  anchorRef: RefObject<HTMLElement | null>;
}

/**
 * Date chooser: presets (Hari ini · 3/7/30 hari · Rentang) above a calendar. Popover on desktop, bottom sheet
 * ≤ 768px. Native modal <dialog> (focus trap, Esc).
 */
export function DatePicker({ open, onClose, days, value, latest, running, onChange, anchorRef }: DatePickerProps) {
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
      aria-label="Pilih tanggal atau rentang"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none rounded-t-[var(--radius-lg)] border border-line bg-surface p-0 text-fg shadow-3",
        // Desktop popover (POPOVER_W wide); Tailwind needs these as literal class names.
        "min-[769px]:top-[var(--dp-top)] min-[769px]:right-auto min-[769px]:bottom-auto min-[769px]:left-[var(--dp-left)] min-[769px]:w-[344px] min-[769px]:rounded-[var(--radius-lg)] min-[769px]:shadow-2",
        "min-[769px]:backdrop:bg-transparent min-[769px]:open:animate-[rise-in_var(--dur-fast)_var(--ease-out)]",
      )}
    >
      {open && <Calendar days={days} value={value} latest={latest} running={running} onChange={onChange} onClose={onClose} />}
    </dialog>
  );
}

function Calendar({ days, value, latest, running, onChange, onClose }: Omit<DatePickerProps, "open" | "anchorRef">) {
  const editionDays = useMemo(() => [...days.keys()].sort(), [days]);
  const first = editionDays[0];
  const end = value.mode === "day" ? value.date : value.to;
  // Range picking: click a start, then an end; any day between the first and latest edition counts.
  const [picking, setPicking] = useState(value.mode === "range" && !value.preset);
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState(end.slice(0, 7));
  const [focus, setFocus] = useState(end);
  const moved = useRef(false);
  const grid = useRef<HTMLTableElement>(null);
  const monthId = useId();
  const today = todayWib();
  const enabled = useMemo(() => (picking ? rangeDays({ from: first, to: latest }) : editionDays), [picking, first, latest, editionDays]);
  const selectable = (d: string) => (picking ? d >= first && d <= latest : days.has(d));

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus]);

  // The band drawn on the grid: the range being picked (start → hovered/focused day), else the current range.
  const preview = start ? (hover ?? focus) : null;
  const band =
    start && preview
      ? start <= preview
        ? { from: start, to: preview }
        : { from: preview, to: start }
      : value.mode === "range"
        ? value
        : null;

  const pick = (d: string) => {
    if (!selectable(d)) return;
    if (!picking) return onChange({ mode: "day", date: d });
    if (!start) return setStart(d);
    onChange(d < start ? { mode: "range", from: d, to: start } : { mode: "range", from: start, to: d });
  };

  const choosePreset = (p: Preset) => onChange({ mode: "range", from: addDays(end, 1 - PRESETS[p]), to: end, preset: p });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(focus);
      return;
    }
    if (!GRID_KEYS.includes(e.key)) return;
    e.preventDefault();
    const next = keyTarget(e.key, focus, enabled);
    if (!next) return;
    moved.current = true;
    setView(next.slice(0, 7));
    setFocus(next);
  };

  const inView = (d: string) => d.startsWith(view);
  const tabbable = inView(focus) ? focus : inView(end) ? end : enabled.find(inView);
  const minMonth = first.slice(0, 7);
  const maxMonth = latest.slice(0, 7);

  const navBtn =
    "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line disabled:pointer-events-none disabled:opacity-50";
  const segments: { label: string; pressed: boolean; onClick: () => void }[] = [
    {
      label: "Hari ini",
      pressed: !picking && value.mode === "day" && value.date === latest,
      onClick: () => onChange({ mode: "day", date: latest }),
    },
    ...(Object.keys(PRESETS) as Preset[]).map((p) => ({
      label: `${PRESETS[p]} hari`,
      pressed: !picking && value.mode === "range" && value.preset === p,
      onClick: () => choosePreset(p),
    })),
    {
      label: "Rentang",
      pressed: picking,
      onClick: () => {
        setPicking(true);
        setStart(null);
      },
    },
  ];

  return (
    <div className="px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] min-[769px]:pt-4 min-[769px]:pb-4">
      <div className="mb-2 flex items-center justify-between min-[769px]:hidden">
        <p className="eyebrow">Pilih tanggal</p>
        <CloseButton onClick={onClose} />
      </div>

      <div role="group" aria-label="Periode" className="mb-3 grid grid-cols-5 gap-0.5 rounded-[var(--radius-md)] bg-sunken p-1">
        {segments.map((s) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={s.pressed}
            onClick={s.onClick}
            className={cn(
              "h-9 rounded-[var(--radius-sm)] px-1 text-sm font-semibold whitespace-nowrap md:h-8",
              "transition-[color,background-color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
              s.pressed ? "bg-surface text-fg shadow-1" : "text-fg-muted hover:bg-surface/60 hover:text-fg active:bg-line",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mb-2 flex items-center gap-1">
        <h2 id={monthId} aria-live="polite" className="mr-auto pl-1 text-md font-bold capitalize">
          {fmtDate(`${view}-01`, "MMMM yyyy")}
        </h2>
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

      {picking && (
        <p aria-live="polite" className="mb-2 pl-1 text-sm text-fg-muted">
          {start ? `Mulai ${fmtDate(start, "d MMM yyyy")} · pilih tanggal akhir` : "Pilih tanggal awal rentang"}
        </p>
      )}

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
        <tbody onKeyDown={onKeyDown} onMouseLeave={() => setHover(null)}>
          {monthGrid(view).map((week, w) => (
            <tr key={w}>
              {week.map((d, i) => {
                if (!d) return <td key={i} />;
                const kind = days.get(d);
                const can = selectable(d);
                const inBand = !!band && d >= band.from && d <= band.to;
                const isEnd = !!band && (d === band.from || d === band.to);
                const solid = band ? isEnd : !picking && value.mode === "day" && d === value.date;
                const isToday = d === today;
                const label = [
                  fmtDate(d, LONG),
                  kind ? KIND_SR[kind] : "tidak ada edisi",
                  d === running?.date && `sedang berjalan, ${runningAsOf(running)}, ${runningNote(running)}`,
                  band && d === band.from && "awal rentang",
                  band && d === band.to && "akhir rentang",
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
                    aria-selected={can ? inBand || solid : undefined}
                    aria-disabled={can ? undefined : true}
                    aria-current={isToday ? "date" : undefined}
                    onFocus={() => setFocus(d)}
                    onMouseEnter={() => picking && setHover(d)}
                    onClick={() => pick(d)}
                    className={cn("group p-0.5 outline-none", can ? "cursor-pointer" : "cursor-default")}
                  >
                    <span
                      className={cn(
                        "num mx-auto flex h-11 w-full max-w-11 flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] text-sm",
                        "group-focus-visible:outline-2 group-focus-visible:outline-offset-1 group-focus-visible:outline-ring",
                        "transition-colors duration-[var(--dur-fast)]",
                        !can && "text-fg-subtle",
                        can && !solid && !inBand && kind && "bg-sunken font-bold text-fg group-hover:bg-line group-active:bg-line-strong",
                        can && !solid && !inBand && !kind && "text-fg group-hover:bg-sunken group-active:bg-line",
                        inBand && !solid && "bg-brand/15 font-bold text-fg group-hover:bg-brand/25",
                        solid && "bg-brand font-bold text-on-brand group-hover:bg-brand-hover",
                        isToday && !solid && "ring-1 ring-line-strong ring-inset",
                      )}
                    >
                      {Number(d.slice(8))}
                      {kind ? <Marker kind={d === running?.date ? "running" : kind} onBrand={solid} /> : <span aria-hidden className="size-2" />}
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
            {KIND_LABEL[k][0]}
            <span className="text-fg-subtle">· {KIND_LABEL[k][1]}</span>
          </span>
        ))}
        {running && (
          <span className="flex basis-full items-baseline gap-1.5">
            <span className="self-center">
              <Marker kind="running" />
            </span>
            <span>
              Sedang berjalan{" "}
              <span className="text-fg-subtle">
                · {runningAsOf(running)} · {runningNote(running)}
              </span>
            </span>
          </span>
        )}
      </p>
    </div>
  );
}
