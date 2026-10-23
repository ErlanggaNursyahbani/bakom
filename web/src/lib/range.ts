/**
 * Date-range URL state for the top-bar chooser. Pure (client + server); unit-tested in range.test.ts.
 * Dates are 'YYYY-MM-DD' WIB calendar days.
 *
 * URL: no param = the latest edition · ?d=D one edition day · ?r=3d|7d|30d a window ending at the latest
 * edition (or at ?d) · ?from=A&to=B a custom window. Days outside [first edition, latest edition] are clamped.
 */
import { fmtDate, parseDateParam } from "./format";
import type { LiveWindow } from "./live";

export const PRESETS = { "3d": 3, "7d": 7, "30d": 30 } as const;
export type Preset = keyof typeof PRESETS;

export type RangeState =
  | { mode: "day"; date: string }
  | { mode: "range"; from: string; to: string; preset?: Preset };

/** The span of the data: oldest and newest edition dates. */
export interface Bounds {
  first: string;
  latest: string;
}

export interface Coverage {
  available: number;
  total: number;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

/** The URL params this module owns; hrefWith() replaces them and keeps every other param. */
const RANGE_PARAMS = ["d", "r", "from", "to"] as const;

const DAY_MS = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(utc(d) + n * DAY_MS).toISOString().slice(0, 10);
const clamp = (d: string, b: Bounds) => (d < b.first ? b.first : d > b.latest ? b.latest : d);

// Next's ReadonlyURLSearchParams may not be an instance of the global class: test the shape.
const isSearch = (p: Params): p is URLSearchParams => typeof p.get === "function";

function get(p: Params, key: string): string | undefined {
  if (isSearch(p)) return p.get(key) ?? undefined;
  const v = p[key];
  return Array.isArray(v) ? v[0] : v;
}

const isPreset = (v: string | undefined): v is Preset => !!v && Object.hasOwn(PRESETS, v);

/**
 * URL → state. `editionDays` = dates that have an edition (any order): a single ?d that is not an edition
 * falls back to the latest, as before. Custom ranges are clamped to the bounds and put in order.
 */
export function resolveRange(params: Params, editionDays: readonly string[], b: Bounds): RangeState {
  const from = parseDateParam(get(params, "from"));
  const to = parseDateParam(get(params, "to"));
  if (from && to) {
    const [a, z] = from <= to ? [from, to] : [to, from];
    return { mode: "range", from: clamp(a, b), to: clamp(z, b) };
  }
  const d = parseDateParam(get(params, "d"));
  const r = get(params, "r");
  if (isPreset(r)) {
    const end = d ? clamp(d, b) : b.latest;
    return { mode: "range", from: addDays(end, 1 - PRESETS[r]), to: end, preset: r };
  }
  return { mode: "day", date: d && editionDays.includes(d) ? d : b.latest };
}

/** State → this module's URL params (the latest edition / a preset ending there needs no ?d). */
export function rangeParams(s: RangeState, latest: string): Record<string, string> {
  if (s.mode === "day") return s.date === latest ? {} : { d: s.date };
  if (s.preset) return s.to === latest ? { r: s.preset } : { r: s.preset, d: s.to };
  return { from: s.from, to: s.to };
}

/** `path` with the range state applied to `current` params; every other param is kept. */
export function hrefWith(path: string, current: Params, s: RangeState, latest: string): string {
  const p = new URLSearchParams(
    isSearch(current)
      ? [...current.entries()]
      : Object.entries(current).flatMap(([k, v]) => (v === undefined ? [] : [v].flat().map((x) => [k, x]))),
  );
  for (const k of RANGE_PARAMS) p.delete(k);
  for (const [k, v] of Object.entries(rangeParams(s, latest))) p.set(k, v);
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Only the range params of `current`, as a query string ("" or "?d=…"), for links that keep the selection. */
export function rangeQuery(current: Params): string {
  const p = new URLSearchParams();
  for (const k of RANGE_PARAMS) {
    const v = get(current, k);
    if (v) p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `?${qs}` : "";
}

/** First and last day of a state (a day is a one-day span). */
export const spanOf = (s: RangeState) => (s.mode === "day" ? { from: s.date, to: s.date } : { from: s.from, to: s.to });

/** Every calendar day from `from` to `to`, inclusive, oldest first. */
export function rangeDays({ from, to }: { from: string; to: string }): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** How many days of the span have data (`availableDates` may be in any order or contain other days). */
export function coverage(availableDates: readonly string[], span: { from: string; to: string }): Coverage {
  const have = new Set(availableDates);
  const days = rangeDays(span);
  return { available: days.filter((d) => have.has(d)).length, total: days.length };
}

/** "Data tersedia 5 dari 7 hari" */
export const fmtCoverage = (c: Coverage) => `Data tersedia ${c.available} dari ${c.total} hari`;

/**
 * Move a range window by its own length (dir −1 older, +1 newer), keeping its length. A preset keeps
 * its end inside the bounds; a custom range stays fully inside them. Null when it can't move that way.
 */
export function shiftRange(s: Extract<RangeState, { mode: "range" }>, dir: -1 | 1, b: Bounds): RangeState | null {
  const len = rangeDays(s).length;
  if (dir < 0 ? s.from <= b.first : s.to >= b.latest) return null;
  if (s.preset) {
    const to = clamp(addDays(s.to, dir * len), b);
    return { ...s, from: addDays(to, 1 - len), to };
  }
  let from = addDays(s.from, dir * len);
  let to = addDays(s.to, dir * len);
  if (to > b.latest) [from, to] = [addDays(b.latest, 1 - len), b.latest];
  if (from < b.first) [from, to] = [b.first, addDays(b.first, len - 1)];
  return { mode: "range", from, to };
}

/** "16–22 Okt 2026" · "28 Sep – 4 Okt 2026" · "28 Des 2026 – 3 Jan 2027" */
export function fmtSpan(from: string, to: string): string {
  if (from === to) return fmtDate(from, "d MMM yyyy");
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${fmtDate(to, "d MMM yyyy")}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${fmtDate(from, "d MMM")} – ${fmtDate(to, "d MMM yyyy")}`;
  return `${fmtDate(from, "d MMM yyyy")} – ${fmtDate(to, "d MMM yyyy")}`;
}

/** Trigger label: "Kamis, 22 Okt 2026" for a day, "7 hari · 16–22 Okt 2026" for a range. */
export function rangeLabel(s: RangeState): string {
  if (s.mode === "day") return fmtDate(s.date, "EEEE, d MMM yyyy");
  return `${rangeDays(s).length} hari · ${fmtSpan(s.from, s.to)}`;
}

/**
 * Article window of a span: 07.00 WIB the day before `from` → 07.00 WIB on `to`, or → `now` when `to` is the
 * latest edition (its news day is still running). Same rule as liveWindow() for a single older edition.
 */
export function rangeWindow(span: { from: string; to: string }, latest: string, now: Date): LiveWindow {
  return {
    from: new Date(`${addDays(span.from, -1)}T07:00:00+07:00`),
    to: span.to === latest ? now : new Date(`${span.to}T07:00:00+07:00`),
  };
}

/** The edition a page shows: `?d` in day mode, else the newest edition on or before the range end. `dates` newest first. */
export function selectedEdition(params: Params, dates: readonly string[]): string | null {
  if (dates.length === 0) return null;
  const s = resolveRange(params, dates, { first: dates[dates.length - 1], latest: dates[0] });
  const end = s.mode === "day" ? s.date : s.to;
  return dates.find((d) => d <= end) ?? dates[dates.length - 1];
}
