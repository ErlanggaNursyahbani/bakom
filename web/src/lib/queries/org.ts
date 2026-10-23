import "server-only";
import { cache } from "react";
import { sql as defaultSql, type Sql } from "@/lib/db";
import {
  arahanDrafts,
  mergeItems,
  programDrafts,
  reportDrafts,
  statementDrafts,
  toItem,
  type ArahanRow,
  type Draft,
  type OrgItem,
  type OrgSource,
  type ProgramRow,
  type StatementRow,
} from "@/lib/org/rules";
import type { UnitKey } from "@/lib/org/units";
import { latestEditionWith } from "./editions";

/** Edition each derived source is read from (null = no edition on or before the selected date has that data). */
export type SourceDates = Partial<
  Record<Exclude<OrgSource, "isu">, string | null>
>;

/** Actions the given editions' data asks for, with suggested units and deadlines (nothing stored yet). */
export async function deriveActions(
  dates: SourceDates,
  db: Sql = defaultSql,
): Promise<OrgItem[]> {
  const [arahan, statements, programs] = await Promise.all([
    dates.arahan
      ? db<ArahanRow[]>`
          select r.id, r.action, r.actors, r.timing, r.priority, coalesce(i.short_name, i.name) as issue_label
          from recommendations r left join issues i on i.key = r.issue_key
          where r.edition_date = ${dates.arahan} and r.product = 'daily' and r.kind = 'arahan_ringkas'
          order by r.priority, r.sort_order, r.id`
      : [],
    dates.kl
      ? db<StatementRow[]>`
          select s.institution_abbr, i.type as institution_type, s.alignment, s.subtopic, s.is_new, s.is_trigger
          from statements s left join institutions i on i.abbr = s.institution_abbr
          where s.edition_date = ${dates.kl} and s.alignment in ('perlu_diselaraskan', 'menekan')
          order by s.no`
      : [],
    dates.program
      ? db<ProgramRow[]>`
          select ps.program_key, p.name, ps.level, ps.vm, ar.action as arahan_action, ar.actors as arahan_actors,
                 i.responsible_kl
          from program_snapshots ps
          join programs p on p.key = ps.program_key
          left join issues i on i.key = p.issue_key
          left join lateral (
            select r.action, r.actors from recommendations r
            where r.edition_date = ps.edition_date and r.product = 'daily' and r.kind = 'arahan_isu' and r.issue_key = p.issue_key
            order by r.sort_order, r.id limit 1
          ) ar on true
          where ps.edition_date = ${dates.program} and ps.level in ('siaga', 'krisis')`
      : [],
  ]);
  const at = (date: string | null | undefined, drafts: Draft[]) =>
    date ? drafts.map((d) => toItem(d, date)) : [];
  return [
    ...at(dates.arahan, arahanDrafts(arahan)),
    ...at(dates.kl, statementDrafts(statements)),
    ...at(dates.program, programDrafts(programs)),
    ...at(dates.laporan, reportDrafts()),
  ];
}

/** The derived action behind (edition, source, ref), or null (Isu kritis rows are never derived). */
export async function findDerived(
  editionDate: string,
  source: OrgSource,
  sourceRef: string,
  db: Sql = defaultSql,
) {
  if (source === "isu") return null;
  const items = await deriveActions({ [source]: editionDate }, db);
  return items.find((i) => i.sourceRef === sourceRef) ?? null;
}

export interface OrgMatrix {
  date: string;
  /** Where each source came from (curated sections fall back to the latest edition that has them). */
  sources: Required<SourceDates>;
  items: OrgItem[];
}

/**
 * The assignment & follow-up matrix for the selected edition: Arahan, K/L statements and Siaga programs from the
 * latest curated edition on or before it, report outputs of the edition itself, plus every stored row for those
 * editions (assignments, status changes, Isu kritis via Tugaskan).
 */
export async function orgMatrix(
  date: string,
  db: Sql = defaultSql,
): Promise<OrgMatrix> {
  const [arahan, kl, program] = await Promise.all([
    latestEditionWith("arahan", date, db),
    latestEditionWith("statements", date, db),
    latestEditionWith("program_snapshots", date, db),
  ]);
  const sources = { arahan, kl, program, laporan: date };
  const from = [arahan, kl, program, date]
    .filter((d): d is string => !!d)
    .sort()[0];
  const [derived, stored] = await Promise.all([
    deriveActions(sources, db),
    db<OrgItem[]>`
      select id, edition_date, source, source_ref, what, informed, when_text, isu, priority, pic_unit as pic,
             support_units as support, due_at, status, auto
      from org_actions
      where (source = 'arahan' and edition_date = ${arahan})
         or (source = 'kl' and edition_date = ${kl})
         or (source = 'program' and edition_date = ${program})
         or (source = 'laporan' and edition_date = ${date})
         or (source = 'isu' and edition_date between ${from} and ${date})
      order by id`,
  ]);
  return { date, sources, items: mergeItems(derived, stored) };
}

/** Units assigned with Tugaskan on one edition, keyed `${source}:${sourceRef}` (memoized per request). */
export const assignedUnits = cache(
  async (editionDate: string): Promise<Record<string, UnitKey>> => {
    const rows = await defaultSql<
      { source: string; sourceRef: string; pic: UnitKey }[]
    >`
    select source, source_ref, pic_unit as pic from org_actions where edition_date = ${editionDate} and not auto`;
    return Object.fromEntries(
      rows.map((r) => [`${r.source}:${r.sourceRef}`, r.pic]),
    );
  },
);
