/**
 * Pure issue logic shared by Hari Ini (/) and Isu (/isu, /isu/[key]).
 * No DB, no React: everything here is unit-tested in model.test.ts.
 */
import { fmtNumber, fmtPercent } from "@/lib/format";
import { LEVEL_LABEL, TIER_LABEL, vmDelta, type Level, type Tier } from "@/lib/viral";

export type IssueKind = "issue" | "program" | "challenge";

export const KIND_LABEL: Record<IssueKind, string> = {
  issue: "Isu",
  program: "Program",
  challenge: "Tantangan",
};

/** Raw row as returned by `listIssueSnapshots` (camelCased columns). */
export interface IssueSnapshotRecord {
  key: string;
  name: string;
  shortName: string | null;
  kind: IssueKind;
  responsibleKl: string[];
  vm: number | null;
  /** VM printed as "previous" on this edition (often null in seed data). */
  vmPrev: number | null;
  /** VM of the same issue in the previous edition, when that edition exists. */
  prevEditionVm: number | null;
  tier: Tier | null;
  level: Level | null;
  kontraPct: number | null;
  proPct: number | null;
  onlineShare: number | null;
  socialShare: number | null;
  trigger: string | null;
  summary: string | null;
  rank: number | null;
  provenance: Provenance | null;
}

export interface Provenance {
  pdf?: string;
  page?: number;
  /** Pipeline snapshots: how many of the labelled articles carry the interim one-shot Claude label (JSON, snake_case). */
  labelled_interim?: number;
}

export interface IssueRow extends IssueSnapshotRecord {
  /** Short display label (short_name, else name). */
  label: string;
  /** Previous VM used for Δ and the chart tick: printed vm_prev, else previous edition's VM. */
  vmBefore: number | null;
  /** vm − vmBefore (1 decimal), null when either is missing. */
  delta: number | null;
}

export function toIssueRow(r: IssueSnapshotRecord): IssueRow {
  const vmBefore = r.vmPrev ?? r.prevEditionVm ?? null;
  return {
    ...r,
    label: r.shortName?.trim() || r.name,
    vmBefore,
    delta: vmDelta(r.vm, vmBefore),
  };
}

export const LEVEL_SEVERITY: Record<Level, number> = { krisis: 3, siaga: 2, waspada: 1 };

export function isAttentionLevel(level: Level | null): boolean {
  return level === "siaga" || level === "krisis";
}

/** "Perlu perhatian": Siaga/Krisis issues, most severe first, then highest VM. */
export function needsAttention(rows: readonly IssueRow[]): IssueRow[] {
  return rows
    .filter((r) => isAttentionLevel(r.level))
    .sort(
      (a, b) =>
        LEVEL_SEVERITY[b.level!] - LEVEL_SEVERITY[a.level!] ||
        (b.vm ?? -1) - (a.vm ?? -1) ||
        a.label.localeCompare(b.label, "id"),
    );
}

/** Most severe stored level among issues; null when none has a level. */
export function highestLevel(rows: readonly IssueRow[]): Level | null {
  let best: Level | null = null;
  for (const r of rows) if (r.level && (!best || LEVEL_SEVERITY[r.level] > LEVEL_SEVERITY[best])) best = r.level;
  return best;
}

/**
 * Pipeline editions have VM but no % kontra until the sentiment labels (Jev) land, so no level can be derived.
 * True when no issue has either: show "Menunggu label sentimen" once instead of a dash per row.
 */
export function sentimentPending(rows: readonly IssueRow[]): boolean {
  return rows.length > 0 && rows.every((r) => r.kontraPct === null && r.level === null);
}

/** % kontra (and so the level) comes from the interim one-shot Claude labels, not Jev. */
export function isInterimSentiment(r: Pick<IssueRow, "kontraPct" | "provenance">): boolean {
  return r.kontraPct !== null && (r.provenance?.labelled_interim ?? 0) > 0;
}

/** Any issue of the edition shows interim kontra: say so once per section. */
export function sentimentInterim(rows: readonly IssueRow[]): boolean {
  return rows.some(isInterimSentiment);
}

/** Highest-VM issue (ties keep rank order). */
export function topIssue(rows: readonly IssueRow[]): IssueRow | null {
  let best: IssueRow | null = null;
  for (const r of rows) {
    if (r.vm === null) continue;
    if (!best || r.vm > (best.vm ?? -1)) best = r;
  }
  return best;
}

// ---------- Filters (URL state) ----------

export type LevelFilter = Level | "none";

export interface IssueFilters {
  level: LevelFilter | null;
  tier: Tier | null;
  kind: IssueKind | null;
}

const LEVEL_VALUES: readonly LevelFilter[] = ["krisis", "siaga", "waspada", "none"];
const TIER_VALUES: readonly Tier[] = ["red", "gold", "grey"];
const KIND_VALUES: readonly IssueKind[] = ["issue", "program", "challenge"];

type Raw = string | string[] | undefined;

function pick<T extends string>(v: Raw, allowed: readonly T[]): T | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && (allowed as readonly string[]).includes(s) ? (s as T) : null;
}

/** Unknown values are ignored (never trusted). */
export function parseIssueFilters(sp: Record<string, Raw>): IssueFilters {
  return {
    level: pick(sp.level, LEVEL_VALUES),
    tier: pick(sp.tier, TIER_VALUES),
    kind: pick(sp.kind, KIND_VALUES),
  };
}

/** What the filters read; range-mode rows carry their latest level/tier and no kind. */
export type FilterFields = Pick<IssueRow, "level" | "tier"> & { kind: IssueKind | null };

export function filterIssues<T extends FilterFields>(rows: readonly T[], f: IssueFilters): T[] {
  return rows.filter(
    (r) =>
      (f.level === null || (f.level === "none" ? r.level === null : r.level === f.level)) &&
      (f.tier === null || r.tier === f.tier) &&
      (f.kind === null || r.kind === f.kind),
  );
}

export const LEVEL_FILTER_OPTIONS: { value: LevelFilter; label: string }[] = [
  { value: "krisis", label: LEVEL_LABEL.krisis },
  { value: "siaga", label: LEVEL_LABEL.siaga },
  { value: "waspada", label: LEVEL_LABEL.waspada },
  { value: "none", label: "Tanpa level" },
];

export const TIER_FILTER_OPTIONS: { value: Tier; label: string }[] = TIER_VALUES.map((t) => ({
  value: t,
  label: TIER_LABEL[t],
}));

export const KIND_FILTER_OPTIONS: { value: IssueKind; label: string }[] = KIND_VALUES.map((k) => ({
  value: k,
  label: KIND_LABEL[k],
}));

/** How many rows an option would show, given the other active filters (faceted count). */
export function facetCount(rows: readonly FilterFields[], f: IssueFilters, dim: keyof IssueFilters, value: string): number {
  return filterIssues(rows, { ...f, [dim]: value } as IssueFilters).length;
}

// ---------- URLs ----------

export type QueryState = Record<string, Raw>;

/**
 * Build `path?query` from the current search params with a patch applied
 * (undefined/null/"" removes a key). Keeps only the first value of each param.
 */
export function hrefWith(path: string, current: QueryState, patch: Record<string, string | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s !== undefined && s !== "" && !(k in patch)) p.set(k, s);
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Issue keys are slugs; anything else in a URL is rejected before it reaches SQL. */
export function isIssueKey(v: string | undefined): v is string {
  return !!v && /^[a-z0-9-]{1,80}$/.test(v);
}

/** `/isu/<key>` keeping the selected edition. */
export function issueHref(key: string, date: string | null): string {
  return hrefWith(`/isu/${encodeURIComponent(key)}`, {}, { d: date });
}

// ---------- Sentences ----------

/** Join names Indonesian-style: "A, B dan C". */
export function joinId(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} dan ${items.at(-1)}`;
}

/** Takeaway for /isu, e.g. "2 Tahun memimpin Viral Meter; 5 dari 16 isu berstatus Siaga atau lebih tinggi." */
export function issuesTakeaway(rows: readonly IssueRow[]): string {
  if (rows.length === 0) return "Belum ada data isu untuk edisi ini.";
  const top = topIssue(rows);
  const krisis = rows.filter((r) => r.level === "krisis").length;
  const siaga = rows.filter((r) => r.level === "siaga").length;
  const lead = top ? `${top.label} memimpin Viral Meter` : "Viral Meter belum tersedia";
  let status: string;
  if (krisis > 0) {
    status = `${fmtNumber(krisis)} isu berstatus Krisis${siaga ? ` dan ${fmtNumber(siaga)} Siaga` : ""}`;
  } else if (siaga > 0) {
    status = `${fmtNumber(siaga)} dari ${fmtNumber(rows.length)} isu berstatus Siaga`;
  } else if (rows.some((r) => r.level)) {
    status = "tidak ada isu berstatus Siaga atau Krisis";
  } else {
    // No level stored at all (e.g. % kontra not labelled yet): don't claim "no Siaga".
    status = sentimentPending(rows) ? "level isu menunggu label sentimen" : "level isu belum dihitung";
  }
  return `${lead}; ${status}.`;
}

/**
 * /isu takeaway: what moved, not who leads (that is the Hari Ini headline). Names the biggest VM
 * mover and how many issues rose or fell; the per-issue deltas stay in the table.
 */
export function issuesMovesTakeaway(rows: readonly IssueRow[]): string {
  const moved = rows.filter((r): r is IssueRow & { delta: number } => r.delta !== null);
  if (moved.length === 0) return "Perubahan Viral Meter belum bisa dihitung: edisi sebelumnya belum ada.";
  const mover = moved.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
  if (mover.delta === 0) return "Viral Meter semua isu tidak bergerak dari edisi sebelumnya.";
  const up = moved.filter((r) => r.delta > 0).length;
  const down = moved.filter((r) => r.delta < 0).length;
  return `${mover.label} ${mover.delta > 0 ? "naik" : "turun"} paling tajam; ${fmtNumber(up)} isu naik, ${fmtNumber(down)} turun sejak edisi sebelumnya.`;
}

/** Detail-page takeaway without numbers (numbers live in the KPI row). */
export function issueHeadline(r: Pick<IssueRow, "name" | "level" | "tier">): string {
  const viral = r.tier ? `viralitas ${TIER_LABEL[r.tier].toLowerCase()}` : "viralitas belum terukur";
  if (r.level) return `${r.name} berstatus ${LEVEL_LABEL[r.level]} dengan ${viral}.`;
  return `${r.name}: ${viral}, belum diberi level.`;
}

export interface ChangeExplanation {
  direction: "naik" | "turun" | "tetap" | null;
  /** One factual sentence about the VM movement. */
  movement: string;
  /** Printed trigger (pemicu), if any. */
  trigger: string | null;
}

/**
 * "Kenapa berubah": VM movement + trigger. Never guesses a previous value. The current VM and the
 * delta are already the KPI right above, so the sentence adds only what they don't show: the old value.
 */
export function explainChange(r: Pick<IssueRow, "vm" | "vmBefore" | "delta" | "trigger">): ChangeExplanation {
  const trigger = r.trigger?.trim() || null;
  if (r.vm === null) {
    return { direction: null, movement: "Viral Meter edisi ini belum tersedia.", trigger };
  }
  if (r.delta === null || r.vmBefore === null) {
    return {
      direction: null,
      movement: "VM edisi sebelumnya belum tersedia, jadi perubahan belum bisa dihitung.",
      trigger,
    };
  }
  if (r.delta === 0) return { direction: "tetap", movement: "VM tidak bergerak dari edisi sebelumnya.", trigger };
  const direction = r.delta > 0 ? "naik" : "turun";
  return {
    direction,
    movement: `VM ${direction} dari ${fmtNumber(r.vmBefore, { digits: 1 })} di edisi sebelumnya.`,
    trigger,
  };
}

/** Pipeline coverage of one issue in the edition window vs the 24 h before (unique title + outlet). */
export interface IssueDrivers {
  articles: number;
  prevArticles: number;
  outlets: number;
  topOutlets: { outlet: string; articles: number }[];
  headlines: { title: string; url: string | null; outlet: string | null; outlets: number }[];
}

/** "Kenapa berubah" from the coverage itself: volume vs the previous window, then who carried it. */
export function explainDrivers(d: IssueDrivers): { volume: string; outlets: string | null } | null {
  if (d.articles === 0 && d.prevArticles === 0) return null;
  const now = `${fmtNumber(d.articles)} berita dari ${fmtNumber(d.outlets)} media`;
  let volume: string;
  if (d.prevArticles === 0) volume = `Diberitakan ${now}; 24 jam sebelumnya belum ada berita.`;
  else {
    const change = Math.round(((d.articles - d.prevArticles) / d.prevArticles) * 100);
    const was = `${fmtNumber(d.prevArticles)} berita di 24 jam sebelumnya`;
    volume =
      change === 0
        ? `Diberitakan ${now}, sama dengan ${was}.`
        : `Diberitakan ${now}, ${change > 0 ? "naik" : "turun"} ${fmtNumber(Math.abs(change))}% dari ${was}.`;
  }
  const outlets = d.topOutlets.length
    ? `Paling banyak dari ${d.topOutlets.map((o) => `${o.outlet} (${fmtNumber(o.articles)})`).join(", ")}.`
    : null;
  return { volume, outlets };
}

/** Accessible one-line description of an issue's numbers (chart rows, tooltips). */
export function issueAria(r: Pick<IssueRow, "label" | "vm" | "tier" | "level" | "kontraPct">): string {
  const parts = [`${r.label}: VM ${fmtNumber(r.vm, { digits: 1, fallback: "belum ada data" })}`];
  if (r.tier) parts.push(`tier ${TIER_LABEL[r.tier]}`);
  if (r.level) parts.push(`level ${LEVEL_LABEL[r.level]}`);
  if (r.kontraPct !== null) parts.push(`kontra ${fmtPercent(r.kontraPct, { digits: 0 })}`);
  return parts.join(", ");
}

// ---------- Evidence helpers ----------

/** Only http(s) URLs are rendered as links (guards against javascript:/data: payloads). */
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** "Daily_Brief.pdf hlm. 5" */
export function fmtProvenance(p: Provenance | null | undefined): string | null {
  if (!p?.pdf) return null;
  return p.page ? `${p.pdf} hlm. ${p.page}` : p.pdf;
}

/** Unique, sorted provenance labels (PDF, then page). */
export function collectSources(list: readonly (Provenance | null | undefined)[]): string[] {
  const seen = new Map<string, { pdf: string; page: number }>();
  for (const p of list) {
    const label = fmtProvenance(p);
    if (label && !seen.has(label)) seen.set(label, { pdf: p!.pdf!, page: p!.page ?? 0 });
  }
  return [...seen.entries()]
    .sort(([, a], [, b]) => a.pdf.localeCompare(b.pdf) || a.page - b.page)
    .map(([label]) => label);
}
