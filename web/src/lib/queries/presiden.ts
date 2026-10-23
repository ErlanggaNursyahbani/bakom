import "server-only";
import type { AvatarImages } from "@/components/ui/Avatar";
import { pickMeasure, type SentimentRow } from "@/components/people/model";
import {
  latestArticles,
  netOf,
  perDay,
  personMatcher,
  PERSONS,
  topIssues,
  type DayPoint,
  type IssueCount,
  type WatchArticle,
  type Who,
} from "@/components/presiden/model";
import { sql as defaultSql, type Sql } from "@/lib/db";
import { mentionMatcher, type LiveWindow } from "@/lib/live";
import { addDays, rangeDays } from "@/lib/range";
import { listStatementsIn, type RangeStatementRow } from "./people";
import { MENTION_SENTIMENT_DAYS } from "./live";
import type { PageRange } from "./range";

/**
 * President Watch: the President's and Vice President's pipeline news in the page's window, their curated sentiment
 * and register statements. Server-only; callers ran requireUser().
 */

const DAY_MS = 86_400_000;
/** The trend shows at least this many days, ending at the selected day. */
export const TREND_MIN_DAYS = 10;
const ISSUES = 6;
const LATEST = 6;

export interface NetSentiment {
  value: number;
  /** "kurasi" = official_sentiment of a curated edition in the span; "jev" = Jev article labels only;
   * "sementara" = article labels of which some are interim. */
  source: "kurasi" | "jev" | "sementara";
  /** Labelled articles (interim) or the curated row's n. */
  n: number | null;
  /** Curated edition the value comes from. */
  edition: string | null;
}

export interface PersonWatch extends AvatarImages {
  who: Who;
  role: string;
  slug: string;
  name: string;
  position: string | null;
  /** Articles in the window naming them (full or call name). */
  mentions: number;
  /** Same, the window of equal length right before; null when that window starts before the pipeline's first article. */
  prevMentions: number | null;
  /** % of the window's articles naming any official that name this person; null when none names an official. */
  share: number | null;
  sentiment: NetSentiment | null;
  trend: DayPoint[];
  issues: IssueCount[];
  latest: WatchArticle[];
  /** Register statements made inside the span. */
  statements: RangeStatementRow[];
  /** Newest statement in the whole register (for the empty note). */
  lastStatementDate: string | null;
}

export interface PresidenWatch {
  window: LiveWindow;
  /** Days on the trend axis, oldest first. */
  trendDays: string[];
  /** Window articles naming any official (full name; President and VP also by call name): the share-of-voice base. */
  officialArticles: number;
  persons: Record<Who, PersonWatch>;
}

type OfficialRow = AvatarImages & { slug: string; name: string; position: string | null };

const between = (rows: readonly WatchArticle[], from: Date, to: Date) =>
  rows.filter((r) => r.publishedAt >= from && r.publishedAt < to);

async function curatedSentiment(slug: string, span: PageRange["span"], db: Sql): Promise<NetSentiment | null> {
  const rows = await db<(SentimentRow & { editionDate: string })[]>`
    select edition_date, scope, net_news, net_comments, net_comments_like_weighted, n, note, provenance
    from official_sentiment
    where official_slug = ${slug}
      and edition_date = (
        select max(edition_date) from official_sentiment
        where official_slug = ${slug} and net_news is not null and edition_date between ${span.from} and ${span.to}
      )`;
  const m = pickMeasure(rows, "netNews");
  if (!m) return null;
  const row = rows.find((r) => r.scope === m.scope);
  return { value: m.value, source: "kurasi", n: row?.n ?? null, edition: row?.editionDate ?? null };
}

export async function getPresidenWatch(range: PageRange, db: Sql = defaultSql): Promise<PresidenWatch> {
  const { span, window: w } = range;
  const spanDays = rangeDays(span);
  const trendFrom =
    spanDays.length >= TREND_MIN_DAYS ? span.from : [addDays(span.to, 1 - TREND_MIN_DAYS), range.first].sort()[1];
  const trendDays = rangeDays({ from: trendFrom, to: span.to });
  const trendStart = new Date(`${addDays(trendFrom, -1)}T07:00:00+07:00`);
  const prevFrom = new Date(w.from.getTime() - (w.to.getTime() - w.from.getTime()));
  const sentFrom = new Date(w.to.getTime() - MENTION_SENTIMENT_DAYS * DAY_MS);
  const fetchFrom = new Date(Math.min(trendStart.getTime(), prevFrom.getTime(), sentFrom.getTime()));

  const [officials, articles, statements, [firstArticle]] = await Promise.all([
    db<OfficialRow[]>`
      select o.slug, o.name, o.position, o.avatar_path, o.avatar_credit, o.avatar_source_url,
             i.logo_path, i.logo_credit, i.logo_source_url
      from officials o left join institutions i on i.abbr = o.institution_abbr`,
    db<WatchArticle[]>`
      select a.id, a.title, a.url, a.outlet, a.published_at, a.title || ' ' || coalesce(a.snippet, '') as text,
             a.issue_key, coalesce(i.short_name, i.name) as issue_label, a.sentiment,
             coalesce(a.provenance->'label'->>'model', '') like 'jev%' as jev
      from articles a left join issues i on i.key = a.issue_key
      where a.source like 'pipeline:%' and a.published_at >= ${fetchFrom} and a.published_at < ${w.to}`,
    listStatementsIn(span),
    db<{ at: Date | null }[]>`select min(published_at) as at from articles where source like 'pipeline:%'`,
  ]);

  const names = officials.map((o) => o.name);
  const matchers = Object.fromEntries(
    (Object.keys(PERSONS) as Who[]).map((who) => {
      const { slug, callName } = PERSONS[who];
      const o = officials.find((x) => x.slug === slug);
      if (!o) throw new Error(`Pejabat ${slug} tidak ada di tabel officials`);
      return [who, personMatcher(o.name, callName, names)];
    }),
  ) as Record<Who, (text: string) => boolean>;
  const anyOfficial = [...names.map((n) => mentionMatcher(n)), ...Object.values(matchers).map((m) => ({ test: m }))];
  const named = between(articles, w.from, w.to).filter((a) => anyOfficial.some((m) => m.test(a.text))).length;
  const hasPrev = !!firstArticle?.at && firstArticle.at <= prevFrom;

  const build = async (who: Who): Promise<PersonWatch> => {
    const { slug, role } = PERSONS[who];
    const o = officials.find((x) => x.slug === slug) as OfficialRow;
    const mine = articles.filter((a) => matchers[who](a.text));
    const now = between(mine, w.from, w.to);
    const sentRows = between(mine, sentFrom, w.to);
    const interim = netOf(sentRows);
    const jevOnly = sentRows.every((r) => r.sentiment === null || r.jev);
    const curated = await curatedSentiment(slug, span, db);
    const own = statements.filter((s) => s.officialSlug === slug);
    const [last] = own.length
      ? []
      : await db<{ d: string | null }[]>`select max(date) as d from statements where official_slug = ${slug}`;
    return {
      ...o,
      who,
      role,
      mentions: now.length,
      prevMentions: hasPrev ? between(mine, prevFrom, w.from).length : null,
      share: named > 0 ? Math.round((now.length / named) * 1000) / 10 : null,
      sentiment: curated ?? (interim && { value: interim.net, source: jevOnly ? "jev" : "sementara", n: interim.n, edition: null }),
      trend: perDay(between(mine, trendStart, w.to), trendDays, span.to),
      issues: topIssues(now, ISSUES),
      latest: latestArticles(now, LATEST),
      statements: own,
      lastStatementDate: own[0]?.date ?? last?.d ?? null,
    };
  };

  const [presiden, wapres] = await Promise.all([build("presiden"), build("wapres")]);
  return { window: w, trendDays, officialArticles: named, persons: { presiden, wapres } };
}
