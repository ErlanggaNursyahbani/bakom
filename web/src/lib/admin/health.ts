import { toWibDate } from "@/lib/format";

/** System-health rules (pure): edition freshness, source and pipeline-run states. */

/** The daily edition is due by 08.00 WIB; before that, yesterday's edition still counts as current. */
export const EDITION_DUE_HOUR_WIB = 8;
export const SOURCE_STALE_HOURS = 24;
export const RUN_STUCK_HOURS = 2;

const HOUR = 3_600_000;

function wibHour(now: Date): number {
  return (now.getUTCHours() + 7) % 24;
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function expectedEditionDate(now: Date): string {
  const today = toWibDate(now);
  return wibHour(now) >= EDITION_DUE_HOUR_WIB ? today : addDays(today, -1);
}

export interface Freshness {
  state: "fresh" | "stale" | "missing";
  expected: string;
  /** Whole editions missing between the latest one and the expected one. */
  daysBehind: number;
  /** Hours since the latest edition's data cut-off (as_of), if known. */
  ageHours: number | null;
}

export function editionFreshness(latest: string | null, asOf: Date | null, now: Date): Freshness {
  const expected = expectedEditionDate(now);
  const ageHours = asOf ? Math.max(0, (now.getTime() - asOf.getTime()) / HOUR) : null;
  if (!latest) return { state: "missing", expected, daysBehind: 0, ageHours };
  const daysBehind = Math.max(0, Math.round((Date.parse(expected) - Date.parse(latest)) / (24 * HOUR)));
  return { state: daysBehind > 0 ? "stale" : "fresh", expected, daysBehind, ageHours };
}

export type SourceState = "ok" | "error" | "stale" | "never";

export function sourceState(s: { lastOkAt: Date | null; lastErrorAt: Date | null }, now: Date): SourceState {
  if (!s.lastOkAt) return s.lastErrorAt ? "error" : "never";
  // >=: the pipeline marks a partial failure by writing the error right after the ok
  // (same millisecond once read into a JS Date), so a tie means degraded, not ok.
  if (s.lastErrorAt && s.lastErrorAt >= s.lastOkAt) return "error";
  return now.getTime() - s.lastOkAt.getTime() > SOURCE_STALE_HOURS * HOUR ? "stale" : "ok";
}

export type RunState = "ok" | "failed" | "running" | "stuck";

export function runState(status: "ok" | "failed" | "running", startedAt: Date, now: Date): RunState {
  if (status === "running" && now.getTime() - startedAt.getTime() > RUN_STUCK_HOURS * HOUR) return "stuck";
  return status;
}

/** 45 dtk · 3 mnt 12 dtk · 1 jam 4 mnt */
export function fmtDuration(ms: number | null): string {
  if (ms === null || ms < 0 || Number.isNaN(ms)) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} mnt ${s % 60} dtk` : `${m} mnt`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} jam ${m % 60} mnt` : `${h} jam`;
}

/** The one takeaway sentence for /admin/kesehatan: the worst problem first, or "all normal". */
export function healthHeadline(p: {
  freshness: Freshness;
  failedFlows: number;
  badSources: number;
  chainOk: boolean;
  dbOk: boolean;
}): string {
  if (!p.dbOk) return "Basis data tidak dapat dihubungi.";
  const problems: string[] = [];
  if (!p.chainOk) problems.push("rantai log audit rusak");
  if (p.freshness.state === "missing") problems.push("belum ada edisi sama sekali");
  if (p.freshness.state === "stale") problems.push(`edisi terlambat ${p.freshness.daysBehind} hari`);
  if (p.failedFlows) problems.push(`${p.failedFlows} alur pipeline gagal atau macet`);
  if (p.badSources) problems.push(`${p.badSources} sumber data bermasalah`);
  if (!problems.length) return "Semua sistem normal; edisi hari ini sudah masuk.";
  return `Perlu tindakan: ${problems.join(", ")}.`;
}
