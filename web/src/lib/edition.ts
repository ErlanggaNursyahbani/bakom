import "server-only";
import { cache } from "react";
import { sql } from "./db";
import { parseDateParam } from "./format";
import { runningEdition, type Running } from "./running";

export interface EditionSummary {
  date: string; // 'YYYY-MM-DD' (WIB day)
  asOf: Date | null;
  statusLevel: "waspada" | "siaga" | "krisis" | null;
}

/** Closed editions, newest first (for the top-bar picker). Edition D closes D 07.00 WIB; the still-open rolling one is hidden. */
export const listEditions = cache(async (): Promise<EditionSummary[]> => {
  return sql<EditionSummary[]>`select date, as_of, status_level from editions
    where date + time '07:00' <= (now() at time zone 'Asia/Jakarta') order by date desc limit 120`;
});

/**
 * The edition a page should show: `?d=YYYY-MM-DD` when it exists, else the latest edition.
 * Returns null when there are no editions at all (render <EmptyState>).
 */
export async function resolveEditionDate(d: string | string[] | undefined): Promise<string | null> {
  const editions = await listEditions();
  const wanted = parseDateParam(d);
  if (wanted && editions.some((e) => e.date === wanted)) return wanted;
  return editions[0]?.date ?? null;
}

/** The edition still collecting (dated after the last 07.00 WIB freeze), or null. Server clock, once per request. */
export const getRunning = cache(async (): Promise<Running | null> => runningEdition(await listEditions(), new Date()));
