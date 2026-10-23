/**
 * Stance towards the government line for Issue & Actor Discovery (/isu). Pure (no DB, no React), unit-tested.
 *
 * Each register statement's alignment maps to a stance: sejalan = pro, menekan = kontra,
 * perlu diselaraskan and netral = netral/campuran. An actor's stance is the group with strictly the most
 * statements; a tie counts as netral/campuran. The actor database itself lives in actorDb.ts.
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

export function stanceOf(c: StanceCounts): Stance {
  const { kontra, netral, pro } = c;
  if (kontra > pro && kontra > netral) return "kontra";
  if (pro > kontra && pro > netral) return "pro";
  return "netral";
}

export function isStance(v: unknown): v is Stance {
  return typeof v === "string" && (STANCES as readonly string[]).includes(v);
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
