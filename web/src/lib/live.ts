/**
 * Pure helpers for the live layer (pipeline articles of the selected edition). No DB; unit-tested in live.test.ts.
 */
import { fmtDate } from "./format";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Half-open time range [from, to) of the articles behind an edition. */
export interface LiveWindow {
  from: Date;
  to: Date;
}

/**
 * The latest edition shows the last 24 h up to now; an older edition shows its WIB news day,
 * 07.00 the day before → 07.00 on the edition date.
 */
export function liveWindow(date: string, latestDate: string | null, now: Date = new Date()): LiveWindow {
  if (date === latestDate) return { from: new Date(now.getTime() - DAY_MS), to: now };
  const to = new Date(`${date}T07:00:00+07:00`);
  return { from: new Date(to.getTime() - DAY_MS), to };
}

// Rank / title prefixes printed before some officials' names ("Kombes Pol Pipit Subiyanto").
const RANK_PREFIX = /^(?:(?:akbp|akp|kombes|brigjen|irjen|komjen|jenderal|pol\.?|tni|dr\.?|prof\.?)\s+)+/i;

function normalize(s: string): string {
  return s.replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
}

/** Names an official is matched on: the full name, plus the name without its rank prefix when it has one. */
export function nameVariants(name: string): string[] {
  const full = normalize(name);
  const bare = full.replace(RANK_PREFIX, "");
  return bare && bare !== full ? [full, bare] : [full];
}

/** Case-insensitive whole-word matcher for an official's name variants. */
export function mentionMatcher(name: string): RegExp {
  const alts = nameVariants(name)
    .map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"))
    .join("|");
  // Names come from the officials table and are regex-escaped above.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, "iu");
}

/**
 * Officials ranked by how many texts (article title + snippet) mention them; unmentioned ones are dropped.
 * Ties: alphabetical. Counts articles, not occurrences.
 */
export function rankMentions<T extends { name: string }>(officials: readonly T[], texts: readonly string[]): (T & { mentions: number })[] {
  const docs = texts.map(normalize);
  return officials
    .map((o) => {
      const re = mentionMatcher(o.name);
      return { ...o, mentions: docs.filter((d) => re.test(d)).length };
    })
    .filter((o) => o.mentions > 0)
    .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name, "id"));
}

/**
 * Net news sentiment for one name: (positif − negatif) / labelled texts that mention it, in % (same scale as the
 * curated net_news). Null when no labelled text mentions it.
 */
export function mentionSentiment(
  name: string,
  rows: readonly { text: string; sentiment: string; jev?: boolean }[],
): { net: number; n: number; interim: boolean } | null {
  const re = mentionMatcher(name);
  const hits = rows.filter((r) => re.test(normalize(r.text)));
  if (hits.length === 0) return null;
  const count = (s: string) => hits.filter((r) => r.sentiment === s).length;
  return {
    net: Math.round(((count("positif") - count("negatif")) / hits.length) * 100),
    n: hits.length,
    interim: hits.some((r) => !r.jev),
  };
}

/** "21 Okt 14.05 – 22 Okt 14.05 WIB" */
export function fmtWindow(w: LiveWindow): string {
  return `${fmtDate(w.from, "d MMM HH.mm")} – ${fmtDate(w.to, "d MMM HH.mm")} WIB`;
}
