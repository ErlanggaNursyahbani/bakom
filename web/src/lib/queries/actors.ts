import "server-only";
import { sql as defaultSql, type Sql } from "@/lib/db";
import type { LiveWindow } from "@/lib/live";
import type { StatementRow } from "@/components/people/model";
import { groupLabel, institutionTypeLabel } from "@/components/people/model";
import {
  abbrActorKey,
  actorInstitutions,
  buildActors,
  institutionActorKey,
  institutionTest,
  officialTest,
  scanMentions,
  statementActorKey,
  toDocs,
  type ActorEntry,
  type InstitutionInput,
  type KlEdge,
  type OfficialInput,
} from "@/components/issues/actorDb";
import { buildProfile, type ProfileReport } from "@/components/issues/profile";
import { latestEditionWith } from "./editions";
import { listIssueSnapshots } from "./issues";
import { listStatements } from "./people";
import type { PageRange } from "./range";

/**
 * Issue & Actor Discovery data: the actor database, the SNA and one actor's Profiling Report.
 * Server-only; callers ran requireUser() (and checked `profiling_aktor` before building a profile).
 */

/** Mentions are counted over at least this many days up to the selected window's end (a day alone is too sparse). */
export const ACTOR_WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function actorWindow(w: LiveWindow): LiveWindow {
  return { from: new Date(Math.min(w.from.getTime(), w.to.getTime() - ACTOR_WINDOW_DAYS * DAY_MS)), to: w.to };
}

interface ArticleRow {
  title: string;
  snippet: string | null;
  url: string | null;
  outlet: string | null;
  publishedAt: Date;
  issueKey: string | null;
  sentiment: string | null;
  jev: boolean;
}

export interface ActorData {
  window: LiveWindow;
  /** Register (curated edition) the statements come from: latest on or before the page's last day. */
  registerDate: string | null;
  /** Edition the stored issue snapshots are read from (the page's last day). */
  snapshotDate: string;
  actors: ActorEntry[];
  issueLabel: Map<string, string>;
  /** Pipeline articles scanned. */
  scanned: number;
  hits: Map<string, number[]>;
  articles: ArticleRow[];
  statements: StatementRow[];
  officials: OfficialInput[];
  institutions: InstitutionInput[];
  /** Curated K/L network of the latest edition on or before the page's last day that has one. */
  kl: { date: string; edges: KlEdge[] } | null;
}

export async function loadActorData(page: PageRange, db: Sql = defaultSql): Promise<ActorData> {
  const window = actorWindow(page.window);
  const registerDate = await latestEditionWith("statements", page.span.to, db);
  const [officials, institutions, issues, articles, statements, klRows] = await Promise.all([
    db<OfficialInput[]>`select slug, name, position, institution_abbr, "group" from officials`,
    db<InstitutionInput[]>`select abbr, name, type from institutions`,
    db<{ key: string; label: string }[]>`select key, coalesce(short_name, name) as label from issues`,
    db<ArticleRow[]>`
      select a.title, a.snippet, a.url, a.outlet, a.published_at, a.issue_key, a.sentiment,
             coalesce(a.provenance->'label'->>'model', '') like 'jev%' as jev
      from articles a
      where a.source like 'pipeline:%' and a.published_at >= ${window.from} and a.published_at < ${window.to}`,
    registerDate ? listStatements(registerDate) : Promise.resolve([] as StatementRow[]),
    db<{ editionDate: string; sourceAbbr: string; targetKind: "topik" | "instansi"; target: string; weight: number }[]>`
      select edition_date, source_abbr, target_kind, target, weight from kl_topic_edges
      where edition_date = (select max(edition_date) from kl_topic_edges where edition_date <= ${page.span.to})
      order by source_abbr, target_kind, weight desc`,
  ]);
  const keyOf = (abbr: string) => abbrActorKey(abbr, institutions, officials);
  const texts = articles.map((a) => ({ text: `${a.title} ${a.snippet ?? ""}`, issueKey: a.issueKey }));
  const tests = new Map([
    ...officials.map((o) => [`o:${o.slug}`, officialTest(o)] as const),
    ...actorInstitutions(institutions).map((i) => [institutionActorKey(i.abbr), institutionTest(i)] as const),
  ]);
  const hits = scanMentions(tests, toDocs(texts));
  const issueLabel = new Map(issues.map((i) => [i.key, i.label]));
  return {
    window,
    registerDate,
    snapshotDate: page.span.to,
    actors: buildActors({ officials, institutions, statements, articles: texts, hits, issueLabel }),
    issueLabel,
    scanned: articles.length,
    hits,
    articles,
    statements,
    officials,
    institutions,
    kl:
      klRows.length > 0
        ? {
            date: klRows[0].editionDate,
            edges: klRows.map((r) => ({
              source: keyOf(r.sourceAbbr),
              kind: r.targetKind,
              target: r.targetKind === "instansi" ? keyOf(r.target) : r.target,
              weight: r.weight,
            })),
          }
        : null,
  };
}

const CO_ACTORS = 6;
const COLLEAGUES = 8;

/** The actor's Profiling Report (one actor of `data.actors`). */
export async function getActorProfile(data: ActorData, actor: ActorEntry, db: Sql = defaultSql): Promise<ProfileReport> {
  const official = actor.slug ? data.officials.find((o) => o.slug === actor.slug) ?? null : null;
  const instAbbr = official?.institutionAbbr ?? actor.institution;
  const inst = instAbbr ? data.institutions.find((i) => i.abbr === instAbbr) ?? null : null;
  const known = new Set(actorInstitutions(data.institutions).map((i) => i.abbr));
  const own = data.statements.filter((s) => statementActorKey(s, known) === actor.key);
  const mine = new Set(data.hits.get(actor.key) ?? []);
  const byKey = new Map(data.actors.map((a) => [a.key, a]));

  const coActors = [...data.hits]
    .filter(([k]) => k !== actor.key && byKey.has(k))
    .map(([k, idx]) => ({ a: byKey.get(k)!, count: idx.filter((i) => mine.has(i)).length }))
    .filter((c) => c.count > 0)
    .sort((x, y) => y.count - x.count || x.a.name.localeCompare(y.a.name, "id"))
    .slice(0, CO_ACTORS)
    .map((c) => ({ name: c.a.name, stance: c.a.stance, count: c.count }));

  const [sentimentDate, arahanDate, watchRows] = await Promise.all([
    latestEditionWith("official_sentiment", data.snapshotDate, db),
    latestEditionWith("recommendations", data.snapshotDate, db),
    listIssueSnapshots(data.snapshotDate, db),
  ]);
  // Curated sentiment is kept per official, or per institution with no official (register speakers have none).
  const subject = actor.slug
    ? db`official_slug = ${actor.slug}`
    : actor.kind === "instansi"
      ? db`official_slug is null and institution_abbr = ${actor.name}`
      : null;
  const [curated, recs] = await Promise.all([
    sentimentDate && subject
      ? db<{ scope: string; netNews: number | null; netComments: number | null; n: number | null }[]>`
          select scope, net_news, net_comments, n from official_sentiment
          where edition_date = ${sentimentDate} and ${subject} order by scope`
      : Promise.resolve([]),
    arahanDate
      ? db<{ action: string; timing: string | null; actors: string[] }[]>`
          select action, timing, actors from recommendations where edition_date = ${arahanDate} order by sort_order nulls last, id`
      : Promise.resolve([]),
  ]);
  const tokens = new Set([actor.name, official?.position, instAbbr, inst?.name].filter((t): t is string => !!t).map((t) => t.toLowerCase()));
  const linked = new Set(actor.issues.map((i) => i.key));

  return buildProfile({
    actor,
    institution: inst ? { abbr: inst.abbr, name: inst.name, type: institutionTypeLabel(inst.type) } : null,
    colleagues: instAbbr
      ? data.officials.filter((o) => o.institutionAbbr === instAbbr && o.slug !== actor.slug).slice(0, COLLEAGUES).map((o) => o.name)
      : [],
    position: official?.position ?? null,
    group: official?.group ? groupLabel(official.group) : null,
    statements: own.map((s) => ({
      date: s.date,
      cluster: s.cluster,
      subtopic: s.subtopic,
      summary: s.summary,
      alignment: s.alignment,
      isTrigger: s.isTrigger,
      outlets: s.outlets ?? [],
      url: s.url,
    })),
    registerDate: data.registerDate,
    articles: [...mine].map((i) => data.articles[i]),
    window: data.window,
    coActors,
    curatedSentiment: curated,
    sentimentDate,
    watch: watchRows
      .filter((w) => linked.has(w.key))
      .map((w) => ({ key: w.key, label: w.label, vm: w.vm, tier: w.tier, level: w.level }))
      .sort((x, y) => (y.vm ?? -1) - (x.vm ?? -1)),
    snapshotDate: watchRows.length > 0 ? data.snapshotDate : null,
    arahan: recs.filter((r) => r.actors.some((x) => tokens.has(x.toLowerCase()))),
    kl: data.kl
      ? {
          date: data.kl.date,
          edges: data.kl.edges
            .filter((e) => e.source === actor.key || e.target === actor.key)
            .map((e) => {
              const other = e.source === actor.key ? e.target : e.source;
              return { kind: e.kind, label: e.kind === "topik" ? other : (byKey.get(other)?.name ?? other.slice(2)), weight: e.weight };
            }),
        }
      : null,
    arahanDate,
    generatedAt: new Date(),
  });
}
