import "server-only";
import { cellText, compareHeadline, compareRows } from "@/components/presiden/model";
import { ALIGNMENT_LABEL, MISALIGNED_ACTION, misalignedFirst, misalignedSeverity, scopeLabel, speakerOf } from "@/components/people/model";
import { sql as defaultSql, type Sql } from "@/lib/db";
import { rankMentions, type LiveWindow } from "@/lib/live";
import type { FlashData, KeywordData, KlData, PresidenDraftData, ProgramData } from "@/lib/reports/quick";
import { vmDelta, type Tier } from "@/lib/viral";
import type { PickIssue } from "@/components/reports/issue-picker";
import { latestEditionWith } from "./editions";
import { getLiveWindow, listLiveIssueArticles } from "./live";
import { listInstitutions, listOfficials, listStatements } from "./people";
import { getPresidenWatch } from "./presiden";
import { resolvePageRange } from "./range";

/**
 * Data behind "Generate cepat" and "Report Topik Custom" (lib/reports/quick.ts builds the sections).
 * Server-only; callers ran requireCapability("buat_draf_laporan").
 */

const TREND = 7;
const ARTICLES = 6;
const OFFICIALS = 5;
const KEYWORD_DAYS = 7;
const DAY_MS = 86_400_000;

async function officialsNamedIn(texts: string[], db: Sql) {
  const officials = await db<{ name: string }[]>`select name from officials`;
  return rankMentions(officials, texts)
    .slice(0, OFFICIALS)
    .map((o) => ({ name: o.name, mentions: o.mentions }));
}

const inWindow = (db: Sql, w: LiveWindow) => db`a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}`;

/** Issues with a snapshot on `date`, highest VM first, with what the Generate laporan picker compares (Flash picker and clarify chips use key/name/vm). */
export async function listIssuesOn(date: string, db: Sql = defaultSql): Promise<PickIssue[]> {
  const w = await getLiveWindow(date);
  const rows = await db<(Omit<PickIssue, "delta"> & { vmBefore: number | null })[]>`
    -- Δ as on /isu: printed vm_prev, else the previous edition's VM when both are curated or both pipeline.
    with prev as (
      select p.date as d from editions p, editions c
      where c.date = ${date} and p.date = (select max(date) from editions where date < ${date})
        and coalesce(p.provenance ? 'pipeline', false) = coalesce(c.provenance ? 'pipeline', false))
    select i.key, i.name, i.short_name, i.responsible_kl, s.vm, coalesce(s.vm_prev, p.vm) as vm_before,
           s.level, s.kontra_pct,
           (select count(*)::int from articles a where a.issue_key = i.key and ${inWindow(db, w)}) as articles
    from issue_snapshots s join issues i on i.key = s.issue_key
    left join issue_snapshots p on p.issue_key = s.issue_key and p.edition_date = (select d from prev)
    where s.edition_date = ${date}
    order by s.vm desc nulls last, i.name`;
  return rows.map(({ vmBefore, ...r }) => ({ ...r, delta: vmDelta(r.vm, vmBefore) }));
}

/** Every tracked issue (the topic parser's vocabulary). */
export function listAllIssues(db: Sql = defaultSql) {
  return db<{ key: string; name: string; shortName: string | null }[]>`select key, name, short_name from issues where active order by name`;
}

/** One issue's snapshot on `date` with its trend, window articles and recommendations; null = no snapshot. */
export async function getFlashData(date: string, key: string, db: Sql = defaultSql): Promise<FlashData | null> {
  const [issue] = await db<(FlashData["issue"] & { asOf: Date | null })[]>`
    select i.key, i.name, s.vm, s.vm_prev, s.tier, s.level, s.kontra_pct, s.pro_pct, s.trigger, s.summary,
           s.analysis, s.dos, s.donts, i.responsible_kl, e.as_of
    from issue_snapshots s join issues i on i.key = s.issue_key join editions e on e.date = s.edition_date
    where s.edition_date = ${date} and s.issue_key = ${key}`;
  if (!issue) return null;
  const w = await getLiveWindow(date);
  const [trend, articles, labels, texts, recDate] = await Promise.all([
    db<FlashData["trend"]>`
      select * from (select s.edition_date as date, s.vm, s.level, not (e.provenance ? 'pipeline') as curated
                     from issue_snapshots s join editions e on e.date = s.edition_date
                     where s.issue_key = ${key} and s.edition_date <= ${date} order by s.edition_date desc limit ${TREND}) t
      order by date`,
    listLiveIssueArticles(key, w, ARTICLES, db),
    db<{ sentiment: string; n: number }[]>`
      select a.sentiment, count(*)::int as n from articles a
      where a.issue_key = ${key} and a.sentiment is not null and ${inWindow(db, w)} group by a.sentiment`,
    db<{ text: string }[]>`select a.title || ' ' || coalesce(a.snippet, '') as text from articles a where a.issue_key = ${key} and ${inWindow(db, w)}`,
    db<{ d: string | null }[]>`select max(edition_date) as d from recommendations where issue_key = ${key} and edition_date <= ${date}`,
  ]);
  const recommendationsDate = recDate[0]?.d ?? null;
  const recommendations = recommendationsDate
    ? await db<FlashData["recommendations"]>`
        select priority, timing, action, actors from recommendations
        where issue_key = ${key} and edition_date = ${recommendationsDate}
        order by priority, sort_order, id`
    : [];
  const count = (k: string) => labels.find((l) => l.sentiment === k)?.n ?? 0;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const { asOf, ...rest } = issue;
  return {
    date,
    asOf,
    issue: { ...rest, tier: rest.tier as Tier | null, analysis: strings(rest.analysis), dos: strings(rest.dos), donts: strings(rest.donts) },
    trend,
    window: w,
    articles: { total: articles.total, items: articles.articles },
    labels: { positif: count("positif"), netral: count("netral"), negatif: count("negatif") },
    officials: await officialsNamedIn(
      texts.map((t) => t.text),
      db,
    ),
    recommendations,
    recommendationsDate,
  };
}

/** Pipeline articles whose title or snippet contains every term, in the 7 days up to `date`'s window end. */
export async function getKeywordData(terms: string[], date: string, db: Sql = defaultSql): Promise<KeywordData> {
  const end = (await getLiveWindow(date)).to;
  const w: LiveWindow = { from: new Date(end.getTime() - KEYWORD_DAYS * DAY_MS), to: end };
  const likes = terms.map((t) => `%${t.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const rows = await db<(KeywordData["items"][number] & { text: string })[]>`
    select a.title, a.outlet, a.url, a.published_at, a.title || ' ' || coalesce(a.snippet, '') as text
    from articles a
    where ${inWindow(db, w)}
      and (select bool_and(lower(a.title || ' ' || coalesce(a.snippet, '')) like p) from unnest(${likes}::text[]) p)
    order by a.published_at desc, a.id desc`;
  const outlets = Map.groupBy(rows.filter((r) => r.outlet), (r) => r.outlet as string);
  // News day = the day ending at the next 07.00 WIB (00.00 UTC), as in articleStats.
  const days = Map.groupBy(rows, (r) => new Date((r.publishedAt as Date).getTime() + DAY_MS).toISOString().slice(0, 10));
  return {
    terms,
    window: w,
    total: rows.length,
    outlets: [...outlets]
      .map(([outlet, rs]) => ({ outlet, articles: rs.length }))
      .sort((a, b) => b.articles - a.articles || a.outlet.localeCompare(b.outlet, "id"))
      .slice(0, 5),
    perDay: [...days].map(([d, rs]) => ({ date: d, articles: rs.length })).sort((a, b) => a.date.localeCompare(b.date)),
    items: rows.slice(0, 8).map((r) => ({ title: r.title, outlet: r.outlet, url: r.url, publishedAt: r.publishedAt })),
    officials: await officialsNamedIn(
      rows.map((r) => r.text),
      db,
    ),
  };
}

/** Program snapshots of the newest edition on or before `date` that has them; null = none at all. */
export async function getProgramData(date: string, db: Sql = defaultSql): Promise<ProgramData | null> {
  const editionDate = await latestEditionWith("program_snapshots", date, db);
  if (!editionDate) return null;
  const programs = await db<ProgramData["programs"]>`
    select p.name, s.vm, s.level, s.social_pro, s.social_kontra, s.news_verdict
    from program_snapshots s join programs p on p.key = s.program_key
    where s.edition_date = ${editionDate}`;
  return { editionDate, date, programs };
}

export async function getKlData(date: string): Promise<KlData> {
  const [registerDate, sentimentDate] = await Promise.all([latestEditionWith("statements", date), latestEditionWith("official_sentiment", date)]);
  const statements = registerDate ? await listStatements(registerDate) : [];
  const [institutions, officials] = await Promise.all([
    listInstitutions(sentimentDate ?? date, statements),
    listOfficials(sentimentDate ?? date, statements),
  ]);
  const counts = { sejalan: 0, perlu_diselaraskan: 0, menekan: 0, netral: 0, total: statements.length };
  for (const s of statements) counts[s.alignment]++;
  const sentiment = [
    ...officials.flatMap((o) => (o.comments ? [{ name: o.name, net: o.comments.value, scope: scopeLabel(o.comments.scope) }] : [])),
    ...institutions.flatMap((i) => (i.comments ? [{ name: i.abbr, net: i.comments.value, scope: scopeLabel(i.comments.scope) }] : [])),
  ].sort((a, b) => a.net - b.net);
  return {
    date,
    registerDate,
    counts,
    misaligned: misalignedFirst(statements)
      .slice(0, 8)
      .map((s) => ({
        speaker: speakerOf(s),
        institution: s.institutionAbbr,
        date: s.date,
        summary: s.summary,
        alignment: ALIGNMENT_LABEL[s.alignment],
        action: MISALIGNED_ACTION[misalignedSeverity(s) ?? "sedang"],
      })),
    vm: institutions
      .flatMap((i) => (i.vm ? [{ abbr: i.abbr, vm: i.vm.vm, topic: scopeLabel(i.vm.topic) }] : []))
      .sort((a, b) => b.vm - a.vm)
      .slice(0, 8),
    sentiment: sentiment.slice(0, 8),
  };
}

export async function getPresidenDraftData(date: string): Promise<PresidenDraftData | null> {
  const range = await resolvePageRange({ d: date });
  if (!range) return null;
  const data = await getPresidenWatch(range);
  const { presiden, wapres } = data.persons;
  return {
    date,
    headline: compareHeadline(presiden.mentions, wapres.mentions),
    window: data.window,
    metrics: compareRows(presiden, wapres).map((r) => ({ label: r.label, presiden: cellText(r.presiden), wapres: cellText(r.wapres) })),
    persons: [presiden, wapres].map((p) => ({
      role: p.role,
      name: p.name,
      issues: p.issues.map((i) => ({ label: i.label, articles: i.articles, net: i.net })),
      statements: p.statements.map((s) => ({ date: s.date, summary: s.summary, alignment: ALIGNMENT_LABEL[s.alignment] })),
      latest: p.latest.map((a) => ({ title: a.title, outlet: a.outlet, url: a.url, publishedAt: a.publishedAt })),
    })),
  };
}
