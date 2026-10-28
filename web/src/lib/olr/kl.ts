import "server-only";
import { governors, type SentimentRow, type StatementRow } from "@/components/people/model";
import { auditView } from "@/lib/audit";
import { getRunning } from "@/lib/edition";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, MENTION_SENTIMENT_DAYS, officialNewsSentiment, rankOfficialMentions } from "@/lib/queries/live";
import {
  getInstitution,
  getOfficial,
  latestStatementEdition,
  listInstitutions,
  listOfficials,
  listStatements,
  listStatementsIn,
  type RangeStatementRow,
} from "@/lib/queries/people";
import { resolvePageRange } from "@/lib/queries/range";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtSpan, rangeParams } from "@/lib/range";
import { editionLabel } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import type { OlrKlDetail, OlrKlPage, OlrKlProfilePage } from "./types";

/**
 * K/L Watch (/kl and /kl/[slug]) payloads for /api/olr/kl*, with the same queries and constants as
 * app/(app)/kl/page.tsx and kl/[slug]/page.tsx. Callers ran getApiUser().
 */

type Params = Record<string, string | undefined>;

/** A register row without what only the statement drawer shows (sources, provenance, image credits): ~30% of the payload. */
const listRow = <T extends StatementRow>(s: T): T => ({
  ...s,
  url: null,
  urls: [],
  provenance: null,
  avatarCredit: null,
  avatarSourceUrl: null,
  logoCredit: null,
  logoSourceUrl: null,
});

// Same numbers as kl/page.tsx.
const MENTION_LIMIT = 8;
const GOVERNOR_LIMIT = 6;

/** /kl for the URL's day or range: everything but the drawers (/api/olr/kl/detail). Null when there are no editions. */
export async function klPage(params: Params): Promise<OlrKlPage | null> {
  const page = await resolvePageRange(params);
  if (!page) return null;
  const span = page.state.mode === "range" ? page.span : null;
  const date = page.span.to;
  const keep: Record<string, string> = span ? rangeParams(page.state, page.latest) : { d: date };
  const [stDate, sentDate, win, running] = await Promise.all([
    latestEditionWith("statements", date),
    latestEditionWith("official_sentiment", date),
    span ? page.window : getLiveWindow(date),
    getRunning(),
  ]);
  const [statements, mentions] = await Promise.all([
    span ? listStatementsIn(span) : stDate ? listStatements(stDate) : Promise.resolve([]),
    rankOfficialMentions(win, Number.MAX_SAFE_INTEGER),
  ]);
  const base = {
    range: page,
    keep,
    date,
    stDate,
    sentDate,
    window: win,
    mentions: mentions.officials.slice(0, MENTION_LIMIT),
    governors: governors(mentions.officials).slice(0, GOVERNOR_LIMIT),
    scanned: mentions.scanned,
    dayMeta: editionLabel(date, running, true),
  };
  if (statements.length === 0) {
    return {
      ...base,
      latestStatement: span ? null : await latestStatementEdition(),
      curatedLine: "",
      statements: [],
      officials: [],
      institutions: [],
      cfg: null,
    };
  }
  const sentimentDate = sentDate ?? date;
  const [officials, institutions, cfg] = await Promise.all([
    listOfficials(sentimentDate, statements),
    listInstitutions(sentimentDate, statements),
    getViralConfig(),
  ]);
  const registers = span ? [...new Set((statements as RangeStatementRow[]).map((s) => s.editionDate))].sort().reverse() : [];
  const curatedLine = span
    ? `${fmtNumber(statements.length)} pernyataan bertanggal ${fmtSpan(span.from, span.to)} · register edisi ${registers.map((d) => fmtDate(d)).join(", ")}`
    : `Peta pernyataan ${stDate ? editionLabel(stDate, running) : "edisi —"}`;
  return { ...base, latestStatement: null, curatedLine, statements: statements.map(listRow), officials, institutions, cfg };
}

/**
 * A /kl drawer (?item= statement on the register tab, ?ki= institution on the instansi tab): validates it like the
 * page (unknown → null = 404), audits the view like the page, and returns the full statement row or the institution detail.
 */
export async function klDetail(userId: string, params: Params, item: string | null, ki: string | null): Promise<OlrKlDetail | null> {
  const page = await resolvePageRange(params);
  if (!page) return null;
  const span = page.state.mode === "range" ? page.span : null;
  const date = page.span.to;
  const keep: Record<string, string> = span ? rangeParams(page.state, page.latest) : { d: date };
  if (item) {
    const stDate = await latestEditionWith("statements", date);
    const statements = span ? await listStatementsIn(span) : stDate ? await listStatements(stDate) : [];
    const statement = statements.find((s) => (span ? `i${s.id}` : String(s.no)) === item);
    if (!statement) return null;
    await auditView(userId, "/kl", { ...keep, statement: statement.no });
    return { statement, institution: null };
  }
  if (!ki) return null;
  const sentDate = await latestEditionWith("official_sentiment", date);
  const inst = await getInstitution(sentDate ?? date, ki);
  if (!inst) return null;
  await auditView(userId, "/kl", { ...keep, institution: inst.abbr });
  return { statement: null, institution: inst };
}

/** /kl/[slug]: the official's profile (audited like the page). `none` = no editions; null = unknown slug (404). */
export async function klProfile(userId: string, slug: string, params: Params): Promise<OlrKlProfilePage | "none" | null> {
  const date = (await resolvePageRange(params))?.span.to;
  if (!date) return "none";
  const [stDate, sentDate, running] = await Promise.all([
    latestEditionWith("statements", date),
    latestEditionWith("official_sentiment", date),
    getRunning(),
  ]);
  const official = await getOfficial(stDate ?? date, slug, sentDate ?? date);
  if (!official) return null;
  await auditView(userId, `/kl/${official.slug}`, { d: date });
  const live = official.sentiment.length ? null : await officialNewsSentiment(official.name, date);
  const sentiment: SentimentRow[] = live
    ? [
        {
          scope: "berita_7_hari",
          netNews: live.net,
          netComments: null,
          netCommentsLikeWeighted: null,
          n: live.n,
          note: `Dari berita pipeline ${MENTION_SENTIMENT_DAYS} hari terakhir yang menyebut ${official.name}.`,
          provenance: null,
        },
      ]
    : official.sentiment;
  return { date, stDate, meta: `Profil ${official.name} · ${editionLabel(date, running)}`, official, sentiment, interim: !!live?.interim };
}
