/**
 * The edition that is still collecting. Editions are named after the morning brief they become: edition D holds
 * the news of D-1 07.00 → D 07.00 WIB and freezes at D 07.00. After 07.00 the realtime crawler already writes
 * D+1, so the newest edition is often dated tomorrow. The UI labels it "berjalan" instead of showing that date.
 * Pure: callers pass `now` from the server (never read the clock while rendering on the client).
 */
import { fmtDate, fmtDateLong, fmtTime } from "./format";

export interface Running {
  date: string;
  asOf: Date | string | null;
}

/** True until edition `date` freezes at 07.00 WIB on its own day. */
export const isRunning = (date: string, now: Date) => now.getTime() < Date.parse(`${date}T07:00:00+07:00`);

/** The newest edition if it is still running (`editions` newest first), else null. */
export function runningEdition(editions: readonly Running[], now: Date): Running | null {
  const top = editions[0];
  return top && isRunning(top.date, now) ? { date: top.date, asOf: top.asOf } : null;
}

/** "data s.d. 10.05 WIB" */
export const runningAsOf = (r: Running) => (r.asOf ? `data s.d. ${fmtTime(r.asOf)}` : "data masih masuk");

/** "menjadi Brief Pagi Jumat, 23 Okt pukul 07.00" */
export const runningNote = (r: Running) => `menjadi Brief Pagi ${fmtDate(r.date, "EEEE, d MMM")} pukul 07.00`;

/**
 * Dateline for an edition: "edisi 22 Okt 2026", or "edisi berjalan (s.d. 10.05 WIB)" for the running one.
 * `capital` starts it with "Edisi" (a meta line that begins with it).
 */
export function editionLabel(date: string, running: Running | null, capital = false): string {
  const s =
    running?.date === date
      ? `edisi berjalan${running.asOf ? ` (s.d. ${fmtTime(running.asOf)})` : ""}`
      : `edisi ${fmtDate(date)}`;
  return capital ? `E${s.slice(1)}` : s;
}

/** Eyebrow day: "Kamis, 22 Oktober 2026", or "edisi berjalan (s.d. 10.05 WIB)" for the running edition. */
export const editionDayLong = (date: string, running: Running | null) =>
  running?.date === date ? editionLabel(date, running) : fmtDateLong(date);
