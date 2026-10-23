/**
 * Tokoh & K/L domain logic. Pure (no DB, no React) so it is unit-tested and usable on client and server.
 */
import { parseDateParam } from "@/lib/format";

export type Alignment = "sejalan" | "perlu_diselaraskan" | "menekan" | "netral";

export const ALIGNMENTS: readonly Alignment[] = ["sejalan", "perlu_diselaraskan", "menekan", "netral"];

export const ALIGNMENT_LABEL: Record<Alignment, string> = {
  sejalan: "Sejalan",
  perlu_diselaraskan: "Perlu diselaraskan",
  menekan: "Menekan",
  netral: "Netral",
};

/** Chart/segment color per alignment (tokens; matches the chip tones in DESIGN.md). */
export const ALIGNMENT_COLOR: Record<Alignment, string> = {
  sejalan: "var(--positive)",
  perlu_diselaraskan: "var(--chart-2)",
  menekan: "var(--negative)",
  netral: "var(--neutral)",
};

export function isAlignment(v: unknown): v is Alignment {
  return typeof v === "string" && (ALIGNMENTS as readonly string[]).includes(v);
}

export type AlignmentCounts = Record<Alignment, number> & { total: number };

export function emptyCounts(): AlignmentCounts {
  return { sejalan: 0, perlu_diselaraskan: 0, menekan: 0, netral: 0, total: 0 };
}

export function countAlignments(rows: readonly { alignment: Alignment }[]): AlignmentCounts {
  return rows.reduce<AlignmentCounts>(
    (acc, r) => ({
      ...acc,
      [r.alignment]: acc[r.alignment] + 1,
      total: acc.total + 1,
    }),
    emptyCounts(),
  );
}

/** Alignment counts per key (e.g. per official slug or institution); rows with a null key are skipped. */
export function countAlignmentsBy<T extends { alignment: Alignment }>(
  rows: readonly T[],
  keyOf: (row: T) => string | null,
): Map<string, AlignmentCounts> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return new Map([...groups].map(([k, list]) => [k, countAlignments(list)]));
}

/** perlu diselaraskan + menekan: statements that are not (yet) aligned with the government line. */
export function notAligned(c: AlignmentCounts): number {
  return c.perlu_diselaraskan + c.menekan;
}

// ---------------------------------------------------------------- labels

const SCOPE_LABEL: Record<string, string> = {
  umum: "Umum",
  mbg: "MBG",
  karhutla: "Karhutla",
  berita_7_hari: "Berita 7 hari terakhir",
};

export function scopeLabel(scope: string): string {
  return SCOPE_LABEL[scope] ?? humanize(scope);
}

const GROUP_LABEL: Record<string, string> = {
  eksekutif_pusat: "Eksekutif pusat",
  legislatif: "Legislatif",
  aparat: "Aparat",
  daerah: "Daerah",
  negara_lain: "Negara lain",
  non_pemerintah: "Non-pemerintah",
};

export function groupLabel(group: string | null): string {
  return group ? (GROUP_LABEL[group] ?? humanize(group)) : "Lainnya";
}

const INSTITUTION_TYPE_LABEL: Record<string, string> = {
  presiden: "Kepresidenan",
  kementerian: "Kementerian",
  kemenko: "Kemenko",
  lembaga: "Lembaga",
  aparat: "Aparat",
  pemda: "Pemerintah daerah",
  legislatif: "Legislatif",
  bumn: "BUMN",
  masyarakat_sipil: "Masyarakat sipil",
  negara_lain: "Negara lain",
};

export function institutionTypeLabel(type: string | null): string {
  return type ? (INSTITUTION_TYPE_LABEL[type] ?? humanize(type)) : "Lainnya";
}

/** Statement clusters of the Peta Pernyataan (K1–K4). Unknown keys are humanized. */
const STATEMENT_CLUSTER_LABEL: Record<string, string> = {
  "kebutuhan-dasar": "Kebutuhan dasar & dampak turunan",
  "status-karhutla": "Status karhutla",
  "penegakan-hukum": "Penegakan hukum",
  "respons-internasional": "Respons internasional",
};

export function statementClusterLabel(key: string | null): string {
  return key ? (STATEMENT_CLUSTER_LABEL[key] ?? humanize(key)) : "Tanpa klaster";
}

/** "status-karhutla" / "non_pemerintah" -> "Status karhutla" / "Non pemerintah" */
export function humanize(key: string): string {
  const s = key.replace(/[-_]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : key;
}

/** Institution abbreviation -> series slug: "Kemenko Polkam" -> "kemenko-polkam", "ATR/BPN" -> "atr-bpn". */
export function abbrSlug(abbr: string): string {
  return abbr
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ---------------------------------------------------------------- sentiment

export interface SentimentRow {
  scope: string;
  netNews: number | null;
  netComments: number | null;
  netCommentsLikeWeighted: number | null;
  n: number | null;
  note: string | null;
  provenance: Provenance | null;
}

export interface Provenance {
  pdf?: string;
  page?: number;
}

export interface Measure {
  value: number;
  scope: string;
}

/**
 * One headline value per measure: the 'umum' scope wins, else the first other scope alphabetically.
 * News and comments are separate measures — never blended.
 */
export function pickMeasure(rows: readonly SentimentRow[], field: "netNews" | "netComments"): Measure | null {
  const withValue = rows.filter((r) => r[field] !== null);
  const ordered = [...withValue].sort((a, b) => (a.scope === "umum" ? -1 : b.scope === "umum" ? 1 : a.scope.localeCompare(b.scope)));
  const hit = ordered[0];
  return hit ? { value: hit[field] as number, scope: hit.scope } : null;
}

/** Tone of a net score (−100..100) for chips/bars. Within ±5 counts as neutral. */
export function netTone(v: number | null): "positive" | "negative" | "neutral" {
  if (v === null) return "neutral";
  if (v > 5) return "positive";
  if (v < -5) return "negative";
  return "neutral";
}

// ---------------------------------------------------------------- register filters

export interface StatementRow {
  id: number;
  no: number;
  date: string | null;
  officialSlug: string | null;
  officialName: string | null;
  speakerName: string | null;
  speakerPosition: string | null;
  institutionAbbr: string | null;
  cluster: string | null;
  subtopic: string | null;
  summary: string;
  alignment: Alignment;
  isNew: boolean;
  isTrigger: boolean;
  periodTag: string | null;
  responseNet: number | null;
  responseLabel: string | null;
  outlets: string[];
  url: string | null;
  urls: string[];
  provenance: Provenance | null;
  /** Speaker photo (official) and logo (official's institution, else the statement's); docs/avatars.md. */
  avatarPath: string | null;
  avatarCredit: string | null;
  avatarSourceUrl: string | null;
  logoPath: string | null;
  logoCredit: string | null;
  logoSourceUrl: string | null;
}

/** Display name of a statement's speaker: official profile name, else the printed speaker. */
export function speakerOf(s: Pick<StatementRow, "officialName" | "speakerName" | "institutionAbbr">): string {
  return s.officialName ?? s.speakerName ?? s.institutionAbbr ?? "Penutur tidak tercatat";
}

/** All source links of a statement, de-duplicated, http(s) only. */
export function statementLinks(s: Pick<StatementRow, "url" | "urls">): string[] {
  const all = [s.url, ...s.urls].filter((u): u is string => typeof u === "string" && /^https?:\/\//i.test(u));
  return [...new Set(all)];
}

export interface RegisterFilters {
  cluster: string | null;
  alignment: Alignment | null;
  isNew: boolean;
  isTrigger: boolean;
  from: string | null;
  to: string | null;
  q: string | null;
  inst: string | null;
}

type Params = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function cleanText(v: string | undefined, max: number): string | null {
  const s = v?.trim().replace(/\s+/g, " ");
  return s ? s.slice(0, max) : null;
}

/** Validates register filters from the URL. Invalid values are dropped, never trusted. */
export function parseRegisterFilters(sp: Params): RegisterFilters {
  const al = one(sp.al);
  const cluster = cleanText(one(sp.kl), 64);
  return {
    cluster: cluster && /^[a-z0-9-]+$/.test(cluster) ? cluster : null,
    alignment: isAlignment(al) ? al : null,
    isNew: one(sp.baru) === "1",
    isTrigger: one(sp.pemicu) === "1",
    from: parseDateParam(one(sp.dari)),
    to: parseDateParam(one(sp.sampai)),
    q: cleanText(one(sp.q), 100),
    inst: cleanText(one(sp.inst), 80),
  };
}

export function activeFilterCount(f: RegisterFilters): number {
  return [f.cluster, f.alignment, f.isNew || null, f.isTrigger || null, f.from, f.to, f.q, f.inst].filter(Boolean).length;
}

function haystack(s: StatementRow): string {
  return [s.summary, s.officialName, s.speakerName, s.speakerPosition, s.institutionAbbr, s.subtopic, ...s.outlets]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("id");
}

export function filterStatements(rows: readonly StatementRow[], f: RegisterFilters): StatementRow[] {
  const needle = f.q?.toLocaleLowerCase("id") ?? null;
  return rows.filter(
    (s) =>
      (!f.cluster || s.cluster === f.cluster) &&
      (!f.alignment || s.alignment === f.alignment) &&
      (!f.isNew || s.isNew) &&
      (!f.isTrigger || s.isTrigger) &&
      (!f.inst || s.institutionAbbr === f.inst) &&
      (!f.from || (s.date !== null && s.date >= f.from)) &&
      (!f.to || (s.date !== null && s.date <= f.to)) &&
      (!needle || haystack(s).includes(needle)),
  );
}

// ---------------------------------------------------------------- takeaways

/** Institution with the most statements of a given alignment (ties: alphabetical). */
export function topInstitutionFor(rows: readonly StatementRow[], alignment: Alignment): string | null {
  const counts = countAlignmentsBy(rows, (r) => r.institutionAbbr);
  const ranked = [...counts]
    .filter(([, c]) => c[alignment] > 0)
    .sort((a, b) => b[1][alignment] - a[1][alignment] || a[0].localeCompare(b[0], "id"));
  return ranked[0]?.[0] ?? null;
}

/** Share as a rounded whole percent, or null when the base is 0. */
export function sharePct(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 100) : null;
}

/**
 * Page takeaway for /kl. Written as a conclusion and uses a share (not the raw counts the KPI row shows),
 * so no number is repeated on screen.
 */
export function peopleTakeaway(rows: readonly StatementRow[]): string {
  const c = countAlignments(rows);
  if (c.total === 0) return "Belum ada pernyataan pejabat yang terpetakan untuk edisi ini.";
  const pct = sharePct(notAligned(c), c.total) ?? 0;
  const pressing = topInstitutionFor(rows, "menekan");
  const head = pct === 0 ? "Semua pernyataan pejabat sejalan" : `${pct}% pernyataan pejabat belum sejalan`;
  return pressing ? `${head}; suara yang menekan terbanyak datang dari ${pressing}.` : `${head}.`;
}

/** Takeaway for one official's profile page (no raw numbers: they sit in the KPI row). */
export function officialTakeaway(name: string, counts: AlignmentCounts, comments: Measure | null, news: Measure | null): string {
  const parts: string[] = [];
  if (counts.total === 0) parts.push(`${name} belum punya pernyataan terpetakan`);
  else if (counts.menekan > 0 && counts.menekan >= counts.sejalan) parts.push(`Pernyataan ${name} cenderung menekan`);
  else if (notAligned(counts) * 2 > counts.total) parts.push(`Sebagian besar pernyataan ${name} perlu diselaraskan`);
  else if (counts.sejalan * 2 > counts.total) parts.push(`Pernyataan ${name} mayoritas sejalan`);
  else parts.push(`Pernyataan ${name} beragam`);

  const describe = (m: Measure, what: string) => {
    const tone = netTone(m.value);
    const word = tone === "positive" ? "positif" : tone === "negative" ? "negatif" : "netral";
    return `${what} ${word}`;
  };
  if (comments) parts.push(describe(comments, "respons komentar publik"));
  else if (news) parts.push(describe(news, "pemberitaan"));
  return `${parts.join(", tetapi ")}.`.replace(/, tetapi (respons komentar publik|pemberitaan) (positif|netral)\.$/, "; $1 $2.");
}

// ---------------------------------------------------------------- K/L Watch summaries

const SEVERITY: Record<Alignment, number> = { menekan: 0, perlu_diselaraskan: 1, netral: 2, sejalan: 3 };

/**
 * "Pernyataan tidak selaras dengan pusat": perlu diselaraskan + menekan, the most urgent first
 * (menekan, then pemicu, then the newest date, then the register number).
 */
export function misalignedFirst(rows: readonly StatementRow[]): StatementRow[] {
  return rows
    .filter((s) => s.alignment === "menekan" || s.alignment === "perlu_diselaraskan")
    .sort(
      (a, b) =>
        SEVERITY[a.alignment] - SEVERITY[b.alignment] ||
        Number(b.isTrigger) - Number(a.isTrigger) ||
        (b.date ?? "").localeCompare(a.date ?? "") ||
        a.no - b.no,
    );
}

export interface VmLeader {
  abbr: string;
  vm: number;
  topic: string;
}

/**
 * Institutions that have a K/L Viral Meter: how many are measured, how many are above `redMin` (the Tinggi tier,
 * same rule as lib/viral tierOf), and the highest one. Unmeasured institutions are not counted.
 */
export function institutionVmSummary(
  rows: readonly { abbr: string; vm: { vm: number; topic: string } | null }[],
  redMin: number,
): { measured: number; high: number; top: VmLeader | null } {
  const measured = rows.flatMap((r) => (r.vm ? [{ abbr: r.abbr, vm: r.vm.vm, topic: r.vm.topic }] : []));
  const top = measured.reduce<VmLeader | null>((best, r) => (!best || r.vm > best.vm ? r : best), null);
  return { measured: measured.length, high: measured.filter((r) => r.vm > redMin).length, top };
}

// ---------------------------------------------------------------- K/L Watch: severity, action, risk

export type Severity = "tinggi" | "sedang";

/**
 * Severity of a statement that is not aligned: menekan, or one that triggered a negative response (pemicu), is
 * "tinggi"; perlu diselaraskan is "sedang". Aligned or neutral statements have none.
 */
export function misalignedSeverity(s: Pick<StatementRow, "alignment" | "isTrigger">): Severity | null {
  if (s.alignment === "menekan" || (s.isTrigger && s.alignment === "perlu_diselaraskan")) return "tinggi";
  return s.alignment === "perlu_diselaraskan" ? "sedang" : null;
}

/** BAKOM's follow-up per severity (old K/L Watch "Aksi"), written out on each misaligned statement. */
export const MISALIGNED_ACTION_SHORT: Record<Severity, string> = {
  tinggi: "Klarifikasi bersama < 6 jam",
  sedang: "Samakan di rapat narasi",
};

export const MISALIGNED_ACTION: Record<Severity, string> = {
  tinggi: "Hubungi humas instansi dalam 6 jam; siapkan klarifikasi bersama dengan data pusat.",
  sedang: "Samakan data dan pesan di rapat narasi berikutnya.",
};

export type InstitutionRisk = "tinggi" | "sedang" | "rendah";

export const RISK_LABEL: Record<InstitutionRisk, string> = { tinggi: "Tinggi", sedang: "Sedang", rendah: "Rendah" };

/**
 * Risk of an institution on the selected day, derived from data it has: "tinggi" when its K/L Viral Meter is in the
 * Tinggi tier (> redMin) or it made a menekan statement; "sedang" when its VM is Sedang (> goldMin) or a statement
 * needs aligning; "rendah" otherwise (including no VM and no statements). Documented on /panduan.
 */
export function institutionRisk(
  r: { vm: { vm: number } | null; counts: Pick<AlignmentCounts, "menekan" | "perlu_diselaraskan"> },
  cfg: { tierGoldMin: number; tierRedMin: number },
): InstitutionRisk {
  const v = r.vm?.vm ?? null;
  if ((v !== null && v > cfg.tierRedMin) || r.counts.menekan > 0) return "tinggi";
  if ((v !== null && v > cfg.tierGoldMin) || r.counts.perlu_diselaraskan > 0) return "sedang";
  return "rendah";
}

export interface GroupSentiment {
  group: string | null;
  label: string;
  /** Officials in the group with at least one measure. */
  measured: number;
  /** Unweighted mean of the officials' net values, per measure (never blended); null when none has it. */
  comments: { avg: number; n: number } | null;
  news: { avg: number; n: number } | null;
}

const mean = (vs: number[]) => (vs.length ? { avg: Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 10) / 10, n: vs.length } : null);

/** "Sentimen per kelompok pejabat": officials' net comments and net news averaged per group, most measured first. */
export function groupSentiment(rows: readonly { group: string | null; news: Measure | null; comments: Measure | null }[]): GroupSentiment[] {
  const groups = new Map<string | null, typeof rows>();
  for (const r of rows) if (r.news || r.comments) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  return [...groups]
    .map(([group, rs]) => ({
      group,
      label: groupLabel(group),
      measured: rs.length,
      comments: mean(rs.flatMap((r) => (r.comments ? [r.comments.value] : []))),
      news: mean(rs.flatMap((r) => (r.news ? [r.news.value] : []))),
    }))
    .sort((a, b) => b.measured - a.measured || a.label.localeCompare(b.label, "id"));
}

/** Governors (position "Gubernur …") among ranked mentions, in rank order. */
export function governors<T extends { position: string | null }>(rows: readonly T[]): T[] {
  return rows.filter((r) => /^gubernur\b/i.test(r.position?.trim() ?? ""));
}
