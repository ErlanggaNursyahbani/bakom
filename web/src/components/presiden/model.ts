/**
 * President Watch: pure helpers (no DB). Unit-tested in model.test.ts.
 * Mentions are pipeline articles (title + snippet) that name the President or Vice President.
 */
import { mentionMatcher } from "@/lib/live";
import { fmtNumber } from "@/lib/format";

export type Who = "presiden" | "wapres";
export type View = Who | "bandingkan";

/**
 * The two officials rows this module watches. `callName` is the name the press uses on its own ("Presiden Prabowo",
 * "Wapres Gibran"): matching on the full name only would miss most articles.
 */
export const PERSONS: Record<Who, { slug: string; role: string; callName: string }> = {
  presiden: { slug: "prabowo-subianto", role: "Presiden", callName: "Prabowo" },
  wapres: { slug: "gibran-rakabuming-raka", role: "Wapres", callName: "Gibran" },
};

export const VIEWS: readonly { value: View; label: string }[] = [
  { value: "presiden", label: "Presiden" },
  { value: "wapres", label: "Wakil Presiden" },
  { value: "bandingkan", label: "Bandingkan" },
];

/** ?p= → view; anything else is the President. */
export function parseView(v: string | undefined): View {
  return v === "wapres" || v === "bandingkan" ? v : "presiden";
}

/** Labelled articles a day needs before its net sentiment is plotted (the interim labels are sparse). */
export const MIN_LABELLED = 3;

export interface WatchArticle {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date;
  /** Title + snippet, what the matcher reads. */
  text: string;
  issueKey: string | null;
  issueLabel: string | null;
  sentiment: "positif" | "netral" | "negatif" | null;
  /** The sentiment label comes from Jev (TypeSafe), not an interim one. */
  jev: boolean;
}

// Re-flags an existing RegExp of this module; no outside input.
// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
const everywhere = (re: RegExp) => new RegExp(re.source, "giu");

/**
 * Text test for one person: full name or call name, whole words. Other officials whose name contains the call name
 * ("Angga Raka Prabowo") are blanked out first so they don't count for the President.
 */
export function personMatcher(name: string, callName: string, otherOfficials: readonly string[]): (text: string) => boolean {
  const call = mentionMatcher(callName);
  const self = mentionMatcher(name);
  const blank = otherOfficials.filter((o) => o !== name && call.test(o)).map((o) => everywhere(mentionMatcher(o)));
  return (text) => {
    const t = blank.reduce((s, re) => s.replace(re, " "), text);
    return self.test(t) || call.test(t);
  };
}

/** WIB news day of a time: the day ending at the next 07.00 WIB (same rule as articleStats), capped at `cap`. */
export function newsDay(t: Date, cap: string): string {
  // 07.00 WIB = 00.00 UTC, so the news day is the UTC date one day on.
  const d = new Date(t.getTime() + 86_400_000).toISOString().slice(0, 10);
  return d > cap ? cap : d;
}

/** (positif − negatif) / labelled, in %, rounded; null without labelled articles. */
export function netOf(rows: readonly Pick<WatchArticle, "sentiment">[]): { net: number; n: number } | null {
  const labelled = rows.filter((r) => r.sentiment !== null);
  if (labelled.length === 0) return null;
  const pos = labelled.filter((r) => r.sentiment === "positif").length;
  const neg = labelled.filter((r) => r.sentiment === "negatif").length;
  return { net: Math.round(((pos - neg) / labelled.length) * 100), n: labelled.length };
}

export interface DayPoint {
  day: string;
  mentions: number;
  /** Net % of the day's labelled articles; null below MIN_LABELLED. */
  net: number | null;
  labelled: number;
}

/** One point per day of `days` (zero-mention days included: the pipeline ran, nobody named them). */
export function perDay(rows: readonly WatchArticle[], days: readonly string[], cap: string): DayPoint[] {
  const by = Map.groupBy(rows, (r) => newsDay(r.publishedAt, cap));
  return days.map((day) => {
    const rs = by.get(day) ?? [];
    const s = netOf(rs);
    return { day, mentions: rs.length, net: s && s.n >= MIN_LABELLED ? s.net : null, labelled: s?.n ?? 0 };
  });
}

export interface IssueCount {
  key: string;
  label: string;
  articles: number;
  /** Net % of the issue's labelled articles; null below MIN_LABELLED. */
  net: number | null;
}

/** Issues the person's articles were tagged with, most articles first (ties by name), with net per issue. */
export function topIssues(rows: readonly WatchArticle[], limit: number): IssueCount[] {
  const by = Map.groupBy(
    rows.filter((r) => r.issueKey),
    (r) => r.issueKey as string,
  );
  return [...by.entries()]
    .map(([key, rs]) => {
      const s = netOf(rs);
      return { key, label: rs[0].issueLabel ?? key, articles: rs.length, net: s && s.n >= MIN_LABELLED ? s.net : null };
    })
    .sort((a, b) => b.articles - a.articles || a.label.localeCompare(b.label, "id"))
    .slice(0, limit);
}

/** Newest articles, one per headline (wire copies share a title). */
export function latestArticles(rows: readonly WatchArticle[], limit: number): WatchArticle[] {
  const seen = new Set<string>();
  return [...rows]
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || b.id - a.id)
    .filter((r) => {
      const k = r.title.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

/** Change in %, rounded; null when there is nothing to compare with. */
export function pctChange(now: number, before: number | null): number | null {
  return before ? Math.round(((now - before) / before) * 100) : null;
}

/** BLUF conclusion for one person, from the window's numbers only. */
export function personHeadline(role: string, mentions: number, prev: number | null, topIssue: string | null): string {
  if (mentions === 0) return `Belum ada berita yang menyebut ${role} dalam rentang ini.`;
  const change = pctChange(mentions, prev);
  const trend =
    change === null ? "" : change === 0 ? ", sama dengan periode sebelumnya" : `, ${change > 0 ? "naik" : "turun"} ${fmtNumber(Math.abs(change))}% dari periode sebelumnya`;
  const issue = topIssue ? `; isu terbanyak: ${topIssue}` : "";
  return `${role} disebut di ${fmtNumber(mentions)} berita${trend}${issue}.`;
}

/** BLUF conclusion for the comparison. */
export function compareHeadline(p: number, w: number): string {
  if (p + w === 0) return "Belum ada berita yang menyebut Presiden atau Wapres dalam rentang ini.";
  const share = Math.round((p / (p + w)) * 100);
  return `Presiden disebut di ${fmtNumber(p)} berita, Wapres di ${fmtNumber(w)}: ${fmtNumber(share)}% sorotan berita keduanya ke Presiden.`;
}

/** What compareRows reads of one person (PersonWatch in lib/queries/presiden.ts). */
export interface ComparePerson {
  mentions: number;
  prevMentions: number | null;
  share: number | null;
  sentiment: { value: number; source: "kurasi" | "jev" | "sementara"; n: number | null } | null;
  issues: readonly IssueCount[];
  statements: readonly { alignment: string }[];
}

export interface CompareCell {
  value: string;
  /** Source or basis shown next to the value ("label sementara", "3 berita"). */
  note?: string;
}

export interface CompareRow {
  key: string;
  label: string;
  /** Numbers are set in mono; words (issue names) are not. */
  numeric: boolean;
  presiden: CompareCell;
  wapres: CompareCell;
}

const SENTIMENT_SOURCE = { kurasi: "kurasi", jev: "label Jev", sementara: "label sementara" } as const;

const signed = (v: number, digits = 0) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmtNumber(Math.abs(v), { digits })}`;

function compareCells(p: ComparePerson): Record<string, CompareCell> {
  const change = pctChange(p.mentions, p.prevMentions);
  const top = p.issues[0];
  const off = p.statements.filter((s) => s.alignment === "menekan" || s.alignment === "perlu_diselaraskan").length;
  return {
    mentions: { value: fmtNumber(p.mentions) },
    change: { value: change === null ? "—" : `${signed(change)}%` },
    share: { value: p.share === null ? "—" : `${fmtNumber(p.share, { digits: 1 })}%` },
    net: p.sentiment ? { value: signed(p.sentiment.value), note: SENTIMENT_SOURCE[p.sentiment.source] } : { value: "—" },
    issue: top ? { value: top.label, note: `${fmtNumber(top.articles)} berita` } : { value: "—" },
    statements: { value: fmtNumber(p.statements.length) },
    off: { value: fmtNumber(off) },
  };
}

const COMPARE_LABELS: readonly [string, string][] = [
  ["mentions", "Sebutan berita"],
  ["change", "Perubahan vs periode sebelumnya"],
  ["share", "Share of voice berita pejabat"],
  ["net", "Net sentimen berita"],
  ["issue", "Isu terbanyak"],
  ["statements", "Pernyataan di register"],
  ["off", "Pernyataan belum sejalan"],
];

/** "Bandingkan" metrics table: one row per metric, both persons' values formatted for display. */
export function compareRows(presiden: ComparePerson, wapres: ComparePerson): CompareRow[] {
  const p = compareCells(presiden);
  const w = compareCells(wapres);
  return COMPARE_LABELS.map(([key, label]) => ({ key, label, numeric: key !== "issue", presiden: p[key], wapres: w[key] }));
}

/** "−10 (label sementara)" for plain text (drafts). */
export function cellText(c: CompareCell): string {
  return c.note ? `${c.value} (${c.note})` : c.value;
}
