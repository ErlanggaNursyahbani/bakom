import { formatInTimeZone } from "date-fns-tz";
import { id as localeId } from "date-fns/locale";

/** All display goes through these helpers: id-ID numbers, WIB dates. Safe on client and server. */

export const TZ = "Asia/Jakarta";
export const NO_DATA = "Belum ada data";
export const DASH = "—";

type Num = number | null | undefined;

interface NumOpts {
  /** Fixed number of fraction digits (default: 0 for integers, up to 1 otherwise). */
  digits?: number;
  /** What to return for null/undefined/NaN. Default "—". */
  fallback?: string;
}

function isMissing(n: Num): n is null | undefined {
  return n === null || n === undefined || Number.isNaN(n);
}

/** 18460 -> "18.460", 91.94 -> "91,9" */
export function fmtNumber(n: Num, opts: NumOpts = {}): string {
  if (isMissing(n)) return opts.fallback ?? DASH;
  const digits = opts.digits;
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: digits ?? (Number.isInteger(n) ? 0 : 1),
  }).format(n);
}

/** Percent given as 0–100 value: 91.9 -> "91,9%" */
export function fmtPercent(n: Num, opts: NumOpts = {}): string {
  if (isMissing(n)) return opts.fallback ?? DASH;
  return `${fmtNumber(n, { digits: opts.digits ?? 1 })}%`;
}

/** Signed value, e.g. Score Narasi / deltas: 12.3 -> "+12,3", -4 -> "−4,0" (true minus sign). */
export function fmtSigned(n: Num, opts: NumOpts = {}): string {
  if (isMissing(n)) return opts.fallback ?? DASH;
  const body = fmtNumber(Math.abs(n), { digits: opts.digits ?? 1 });
  if (n > 0) return `+${body}`;
  if (n < 0) return `−${body}`;
  return body;
}

/** Compact: 18460 -> "18,5 rb", 2_300_000 -> "2,3 jt" */
export function fmtCompact(n: Num, opts: NumOpts = {}): string {
  if (isMissing(n)) return opts.fallback ?? DASH;
  return new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: opts.digits ?? 1,
  }).format(n);
}

/** Score Narasi = %positif − %negatif. */
export function scoreNarasi(positivePct: Num, negativePct: Num): number | null {
  if (isMissing(positivePct) || isMissing(negativePct)) return null;
  return Math.round((positivePct - negativePct) * 10) / 10;
}

type DateLike = Date | string | number | null | undefined;

function toDate(d: DateLike): Date | null {
  if (d === null || d === undefined || d === "") return null;
  // A bare 'YYYY-MM-DD' is a WIB calendar day: anchor it at WIB midnight.
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T00:00:00+07:00`);
  const out = d instanceof Date ? d : new Date(d);
  return Number.isNaN(out.getTime()) ? null : out;
}

/** "20 Okt 2026" (default) — any date-fns pattern, rendered in WIB with Indonesian locale. */
export function fmtDate(d: DateLike, pattern = "d MMM yyyy", fallback = DASH): string {
  const date = toDate(d);
  if (!date) return fallback;
  return formatInTimeZone(date, TZ, pattern, { locale: localeId });
}

/** "Senin, 20 Oktober 2026" */
export function fmtDateLong(d: DateLike, fallback = DASH): string {
  return fmtDate(d, "EEEE, d MMMM yyyy", fallback);
}

/** "20 Okt 2026, 07.30 WIB" */
export function fmtDateTime(d: DateLike, fallback = DASH): string {
  const date = toDate(d);
  if (!date) return fallback;
  return `${formatInTimeZone(date, TZ, "d MMM yyyy, HH.mm", { locale: localeId })} WIB`;
}

/** "07.30 WIB" */
export function fmtTime(d: DateLike, fallback = DASH): string {
  const date = toDate(d);
  if (!date) return fallback;
  return `${formatInTimeZone(date, TZ, "HH.mm")} WIB`;
}

/** WIB calendar day of an instant: 'YYYY-MM-DD'. */
export function toWibDate(d: DateLike = new Date()): string {
  const date = toDate(d) ?? new Date();
  return formatInTimeZone(date, TZ, "yyyy-MM-dd");
}

/** Today's WIB calendar day, 'YYYY-MM-DD'. */
export function todayWib(): string {
  return toWibDate(new Date());
}

/** Validate a ?d=YYYY-MM-DD param. Returns the date string or null. */
export function parseDateParam(v: string | string[] | null | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  return s;
}

/** "3 jam lalu" style relative time (Indonesian). */
export function fmtRelative(d: DateLike, now: Date = new Date(), fallback = DASH): string {
  const date = toDate(d);
  if (!date) return fallback;
  const sec = Math.round((now.getTime() - date.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(-sec, "second");
  if (abs < 3600) return rtf.format(-Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(-Math.round(sec / 3600), "hour");
  return rtf.format(-Math.round(sec / 86400), "day");
}
