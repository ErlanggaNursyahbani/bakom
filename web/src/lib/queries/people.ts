import "server-only";
import { sql } from "@/lib/db";
import {
  abbrSlug,
  countAlignmentsBy,
  emptyCounts,
  pickMeasure,
  type AlignmentCounts,
  type Measure,
  type SentimentRow,
  type StatementRow,
} from "@/components/people/model";

/** Statements of one edition, newest statement date first. Officials joined for display names. */
export async function listStatements(date: string): Promise<StatementRow[]> {
  return sql<StatementRow[]>`
    select s.id, s.no, s.date, s.official_slug, o.name as official_name, s.speaker_name, s.speaker_position,
           s.institution_abbr, s.cluster, s.subtopic, s.summary, s.alignment, s.is_new, s.is_trigger, s.period_tag,
           s.response_net, s.response_label, s.outlets, s.url, s.urls, s.provenance
    from statements s
    left join officials o on o.slug = s.official_slug
    where s.edition_date = ${date}
    order by s.date desc nulls last, s.no desc`;
}

interface SentimentDbRow extends SentimentRow {
  officialSlug: string | null;
  institutionAbbr: string | null;
}

async function listSentiment(date: string): Promise<SentimentDbRow[]> {
  return sql<SentimentDbRow[]>`
    select official_slug, institution_abbr, scope, net_news, net_comments, net_comments_like_weighted, n, note, provenance
    from official_sentiment
    where edition_date = ${date}
    order by scope`;
}

function groupBy<T>(rows: readonly T[], keyOf: (r: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k !== null) out.set(k, [...(out.get(k) ?? []), r]);
  }
  return out;
}

export interface OfficialListRow {
  slug: string;
  name: string;
  position: string | null;
  institutionAbbr: string | null;
  group: string | null;
  news: Measure | null;
  comments: Measure | null;
  counts: AlignmentCounts;
}

/** Officials with their two sentiment measures (news, comments) and statement counts for the edition. */
export async function listOfficials(date: string, statements: readonly StatementRow[]): Promise<OfficialListRow[]> {
  const [officials, sentiment] = await Promise.all([
    sql<
      {
        slug: string;
        name: string;
        position: string | null;
        institutionAbbr: string | null;
        group: string | null;
      }[]
    >`
      select slug, name, position, institution_abbr, "group" from officials order by name`,
    listSentiment(date),
  ]);
  const bySlug = groupBy(sentiment, (r) => r.officialSlug);
  const counts = countAlignmentsBy(statements, (s) => s.officialSlug);
  return officials.map((o) => {
    const rows = bySlug.get(o.slug) ?? [];
    return {
      ...o,
      news: pickMeasure(rows, "netNews"),
      comments: pickMeasure(rows, "netComments"),
      counts: counts.get(o.slug) ?? emptyCounts(),
    };
  });
}

export interface VmPoint {
  topic: string;
  vm: number;
  prev: number | null;
}

/**
 * Latest institution-level Viral Meter per institution slug, from series `vm-kl-<topic>:<slug>` up to the edition day.
 * When an institution has several topics, the highest current VM wins.
 */
async function latestInstitutionVm(date: string): Promise<Map<string, VmPoint>> {
  const rows = await sql<{ seriesKey: string; value: number; prev: number | null }[]>`
    select distinct on (series_key) series_key, value,
           lag(value) over (partition by series_key order by ts) as prev
    from series
    where series_key like 'vm-kl-%:%'
      and value is not null
      and ts < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
    order by series_key, ts desc`;
  const out = new Map<string, VmPoint>();
  for (const r of rows) {
    const [prefix, slug] = r.seriesKey.split(":");
    const point = {
      topic: prefix.replace(/^vm-kl-/, ""),
      vm: r.value,
      prev: r.prev,
    };
    const seen = out.get(slug);
    if (!seen || seen.vm < point.vm) out.set(slug, point);
  }
  return out;
}

export interface InstitutionListRow {
  abbr: string;
  name: string;
  type: string | null;
  officials: number;
  news: Measure | null;
  comments: Measure | null;
  vm: VmPoint | null;
  counts: AlignmentCounts;
}

export async function listInstitutions(date: string, statements: readonly StatementRow[]): Promise<InstitutionListRow[]> {
  const [institutions, sentiment, vm] = await Promise.all([
    sql<{ abbr: string; name: string; type: string | null; officials: number }[]>`
      select i.abbr, i.name, i.type, count(o.slug)::int as officials
      from institutions i left join officials o on o.institution_abbr = i.abbr
      group by i.abbr order by i.abbr`,
    listSentiment(date),
    latestInstitutionVm(date),
  ]);
  const byInst = groupBy(
    sentiment.filter((r) => r.officialSlug === null),
    (r) => r.institutionAbbr,
  );
  const counts = countAlignmentsBy(statements, (s) => s.institutionAbbr);
  return institutions.map((i) => {
    const rows = byInst.get(i.abbr) ?? [];
    return {
      ...i,
      news: pickMeasure(rows, "netNews"),
      comments: pickMeasure(rows, "netComments"),
      vm: vm.get(abbrSlug(i.abbr)) ?? null,
      counts: counts.get(i.abbr) ?? emptyCounts(),
    };
  });
}

export interface InstitutionDetail {
  abbr: string;
  name: string;
  type: string | null;
  officials: { slug: string; name: string; position: string | null }[];
  sentiment: SentimentRow[];
}

export async function getInstitution(date: string, abbr: string): Promise<InstitutionDetail | null> {
  const [inst] = await sql<{ abbr: string; name: string; type: string | null }[]>`
    select abbr, name, type from institutions where abbr = ${abbr}`;
  if (!inst) return null;
  const [officials, sentiment] = await Promise.all([
    sql<{ slug: string; name: string; position: string | null }[]>`
      select slug, name, position from officials where institution_abbr = ${abbr} order by name`,
    sql<SentimentRow[]>`
      select scope, net_news, net_comments, net_comments_like_weighted, n, note, provenance
      from official_sentiment
      where edition_date = ${date} and institution_abbr = ${abbr} and official_slug is null
      order by scope`,
  ]);
  return { ...inst, officials, sentiment };
}

export interface OfficialDetail {
  slug: string;
  name: string;
  position: string | null;
  group: string | null;
  institutionAbbr: string | null;
  institutionName: string | null;
  sentiment: SentimentRow[];
  statements: StatementRow[];
}

export async function getOfficial(date: string, slug: string): Promise<OfficialDetail | null> {
  const [o] = await sql<Omit<OfficialDetail, "sentiment" | "statements">[]>`
    select o.slug, o.name, o.position, o."group", o.institution_abbr, i.name as institution_name
    from officials o left join institutions i on i.abbr = o.institution_abbr
    where o.slug = ${slug}`;
  if (!o) return null;
  const [sentiment, statements] = await Promise.all([
    sql<SentimentRow[]>`
      select scope, net_news, net_comments, net_comments_like_weighted, n, note, provenance
      from official_sentiment
      where edition_date = ${date} and official_slug = ${slug}
      order by scope`,
    sql<StatementRow[]>`
      select s.id, s.no, s.date, s.official_slug, ${o.name}::text as official_name, s.speaker_name, s.speaker_position,
             s.institution_abbr, s.cluster, s.subtopic, s.summary, s.alignment, s.is_new, s.is_trigger, s.period_tag,
             s.response_net, s.response_label, s.outlets, s.url, s.urls, s.provenance
      from statements s
      where s.edition_date = ${date} and s.official_slug = ${slug}
      order by s.date desc nulls last, s.no desc`,
  ]);
  return { ...o, sentiment, statements };
}

/** Most recent edition that has mapped statements (for the "pilih edisi lain" link on empty editions). */
export async function latestStatementEdition(): Promise<string | null> {
  const [r] = await sql<{ d: string | null }[]>`select max(edition_date) as d from statements`;
  return r?.d ?? null;
}
