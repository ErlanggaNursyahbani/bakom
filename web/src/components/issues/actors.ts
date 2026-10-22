/**
 * Actor classification for Issue & Actor Discovery (/isu?step=aktor). Pure (no DB, no React), unit-tested.
 *
 * An actor is a speaker in the statement register (official, else the recorded speaker name). Each statement's
 * alignment maps to a stance towards the government line: sejalan = pro, menekan = kontra,
 * perlu diselaraskan and netral = netral/campuran. An actor's stance is the group with strictly the most
 * statements; a tie counts as netral/campuran.
 */
import type { Alignment, StatementRow } from "@/components/people/model";
import { statementClusterLabel } from "@/components/people/model";

export type Stance = "kontra" | "netral" | "pro";

/** Display order: kontra first (needs action), then netral, then pro. */
export const STANCES: readonly Stance[] = ["kontra", "netral", "pro"];

export const STANCE_LABEL: Record<Stance, string> = {
  kontra: "KONTRA pemerintah",
  netral: "Netral / campuran",
  pro: "PRO pemerintah",
};

export const STANCE_SHORT: Record<Stance, string> = { kontra: "Kontra", netral: "Netral", pro: "Pro" };

export const STANCE_OF: Record<Alignment, Stance> = {
  sejalan: "pro",
  menekan: "kontra",
  perlu_diselaraskan: "netral",
  netral: "netral",
};

export type StanceCounts = Record<Stance, number>;

export interface Actor {
  key: string;
  name: string;
  /** Position at the actor's most recent statement ("Menteri Kehutanan"). */
  position: string | null;
  institution: string | null;
  officialSlug: string | null;
  stance: Stance;
  counts: StanceCounts;
  total: number;
  /** Statements flagged as trigger (pemicu) in the register. */
  triggers: number;
  /** Statement clusters (topics) the actor spoke on, as cluster keys, most statements first. */
  clusters: string[];
  latestDate: string | null;
}

type ActorInput = Pick<
  StatementRow,
  "officialSlug" | "officialName" | "speakerName" | "speakerPosition" | "institutionAbbr" | "alignment" | "isTrigger" | "cluster" | "date"
>;

export function stanceOf(c: StanceCounts): Stance {
  const { kontra, netral, pro } = c;
  if (kontra > pro && kontra > netral) return "kontra";
  if (pro > kontra && pro > netral) return "pro";
  return "netral";
}

function actorKey(s: ActorInput): string | null {
  if (s.officialSlug) return s.officialSlug;
  const name = s.speakerName?.trim();
  return name ? `n:${name.toLowerCase()}` : null;
}

/** One row per speaker; statements without any speaker are skipped. Sorted kontra → netral → pro, then by statements. */
export function classifyActors(rows: readonly ActorInput[]): Actor[] {
  const groups = new Map<string, ActorInput[]>();
  for (const r of rows) {
    const k = actorKey(r);
    if (k !== null) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const actors = [...groups].map(([key, list]): Actor => {
    const counts: StanceCounts = { kontra: 0, netral: 0, pro: 0 };
    const clusterCount = new Map<string, number>();
    for (const s of list) {
      counts[STANCE_OF[s.alignment]] += 1;
      if (s.cluster) clusterCount.set(s.cluster, (clusterCount.get(s.cluster) ?? 0) + 1);
    }
    // Most recent statement first (undated last) for the position/institution shown.
    const latest = [...list].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
    return {
      key,
      name: latest.officialName ?? latest.speakerName ?? "Penutur tidak tercatat",
      position: latest.speakerPosition,
      institution: latest.institutionAbbr,
      officialSlug: latest.officialSlug,
      stance: stanceOf(counts),
      counts,
      total: list.length,
      triggers: list.filter((s) => s.isTrigger).length,
      clusters: [...clusterCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
      latestDate: latest.date,
    };
  });
  return actors.sort(
    (a, b) => STANCES.indexOf(a.stance) - STANCES.indexOf(b.stance) || b.total - a.total || a.name.localeCompare(b.name, "id"),
  );
}

export function countStances(actors: readonly Pick<Actor, "stance">[]): StanceCounts {
  const c: StanceCounts = { kontra: 0, netral: 0, pro: 0 };
  for (const a of actors) c[a.stance] += 1;
  return c;
}

export interface ActorFilters {
  stance: Stance | null;
  cluster: string | null;
}

export function isStance(v: unknown): v is Stance {
  return typeof v === "string" && (STANCES as readonly string[]).includes(v);
}

export function filterActors(actors: readonly Actor[], f: ActorFilters): Actor[] {
  return actors.filter((a) => (f.stance === null || a.stance === f.stance) && (f.cluster === null || a.clusters.includes(f.cluster)));
}

export interface ClusterStance {
  cluster: string;
  label: string;
  counts: StanceCounts;
  total: number;
}

/** Statement stance per register cluster (topic), largest first. Statements without a cluster are skipped. */
export function stanceByCluster(rows: readonly Pick<StatementRow, "cluster" | "alignment">[]): ClusterStance[] {
  const m = new Map<string, StanceCounts>();
  for (const r of rows) {
    if (!r.cluster) continue;
    const c = m.get(r.cluster) ?? { kontra: 0, netral: 0, pro: 0 };
    m.set(r.cluster, { ...c, [STANCE_OF[r.alignment]]: c[STANCE_OF[r.alignment]] + 1 });
  }
  return [...m]
    .map(([cluster, counts]) => ({ cluster, label: statementClusterLabel(cluster), counts, total: counts.kontra + counts.netral + counts.pro }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "id"));
}

/** "88 aktor terpetakan: 4 kontra, 20 netral/campuran, 64 pro." */
export function actorsSentence(c: StanceCounts): string {
  const total = c.kontra + c.netral + c.pro;
  return `${total} aktor terpetakan: ${c.kontra} kontra, ${c.netral} netral/campuran, ${c.pro} pro pemerintah.`;
}
