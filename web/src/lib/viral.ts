/**
 * Viral Meter (VM) domain rules. Pure functions — thresholds come from the
 * `viral_meter` setting (see settings.ts `getViralConfig()`), never hardcoded at call sites;
 * the formula's calibration from the `viral_calibration` setting (`getSetting("viral_calibration")`).
 *
 * Mirrors pipeline/bakom_pipeline/score.py, which computes every stored VM (formula in
 * pipeline/README.md, Score); pipeline/tests/fixtures/vm_vectors.json pins both to the same numbers.
 * The client's reference method: VM 0–100 = 0,6 × indeks viral + 0,4 × momentum + 5 bila ada pemicu terjadwal.
 * Indeks viral = mean of logScale(x, board max) over berita 24 jam, unggahan 24 jam and interaksi video 48 jam
 * (components no issue has are left out). Momentum = 50 + 25·log2((n 6 jam + 1)/(n 6 jam kemarin + 1)) on
 * posts, else articles, else 50.
 * Tier:  grey ≤ tierGoldMin (55) < gold ≤ tierRedMin (72) < red
 * Level: Siaga if (VM > siagaVmHigh & kontra ≥ siagaKontraHigh) or (VM ≥ siagaVmMid & kontra ≥ siagaKontraMid),
 *        else Waspada. Krisis (L3) is never computed: it is set explicitly by an analyst/edition.
 */

export type Tier = "grey" | "gold" | "red";
export type Level = "waspada" | "siaga" | "krisis";

export interface ViralConfig {
  tierGoldMin: number;
  tierRedMin: number;
  siagaVmHigh: number;
  siagaKontraHigh: number;
  siagaVmMid: number;
  siagaKontraMid: number;
}

export const DEFAULT_VIRAL_CONFIG: ViralConfig = {
  tierGoldMin: 55,
  tierRedMin: 72,
  siagaVmHigh: 72,
  siagaKontraHigh: 60,
  siagaVmMid: 60,
  siagaKontraMid: 50,
};

export const TIER_LABEL: Record<Tier, string> = {
  grey: "Rendah",
  gold: "Sedang",
  red: "Tinggi",
};

export const LEVEL_LABEL: Record<Level, string> = {
  waspada: "Waspada",
  siaga: "Siaga",
  krisis: "Krisis",
};

export const LEVEL_CODE: Record<Level, string> = {
  waspada: "L1",
  siaga: "L2",
  krisis: "L3",
};

export function tierOf(
  vm: number | null | undefined,
  cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin"> = DEFAULT_VIRAL_CONFIG,
): Tier | null {
  if (vm === null || vm === undefined || Number.isNaN(vm)) return null;
  if (vm > cfg.tierRedMin) return "red";
  if (vm > cfg.tierGoldMin) return "gold";
  return "grey";
}

export function levelOf(
  vm: number | null | undefined,
  kontraPct: number | null | undefined,
  cfg: ViralConfig = DEFAULT_VIRAL_CONFIG,
): Exclude<Level, "krisis"> | null {
  if (vm === null || vm === undefined || kontraPct === null || kontraPct === undefined) return null;
  const high = vm > cfg.siagaVmHigh && kontraPct >= cfg.siagaKontraHigh;
  const mid = vm >= cfg.siagaVmMid && kontraPct >= cfg.siagaKontraMid;
  return high || mid ? "siaga" : "waspada";
}

/** A scheduled trigger ("pemicu terjadwal") an analyst set for an issue: dates inclusive, `to` defaults to `from`. */
export interface ScheduledTrigger {
  issue: string;
  from: string;
  to?: string;
  label?: string;
}

export interface ViralCalibration {
  /** Tells this shape from the fitted v1 one (base/span/refs, migration 015), which is ignored. */
  method: "reference-2026-10";
  /** weight of the viral index; momentum gets 1 − wViral */
  wViral: number;
  /** points for a scheduled trigger */
  triggerBonus: number;
  /** posts (else articles) in the two 6 h windows below which momentum falls back */
  momentumMinVolume: number;
  triggers: ScheduledTrigger[];
}

/** Same numbers as score.py DEFAULT_CAL and db/migrations/025_viral_calibration_reference.sql. */
export const DEFAULT_VIRAL_CALIBRATION: ViralCalibration = {
  method: "reference-2026-10",
  wViral: 0.6,
  triggerBonus: 5,
  momentumMinVolume: 10,
  triggers: [],
};

export const VM_COMPONENTS = ["articles", "posts", "video"] as const;
export type VmComponent = (typeof VM_COMPONENTS)[number];

/** 0–100: ln(1 + x) over ln(1 + top), the board's largest value of the component; clamped. */
export function logScale(x: number, top: number): number {
  if (x <= 0 || top <= 0) return 0;
  return clamp((Math.log1p(x) / Math.log1p(top)) * 100, 0, 100);
}

/** Mean of the log-scaled components the board has (top > 0); 0 when it has none. */
export function viralIndex(values: Partial<Record<VmComponent, number>>, tops: Partial<Record<VmComponent, number>>): number {
  const scores = VM_COMPONENTS.filter((k) => (tops[k] ?? 0) > 0).map((k) => logScale(values[k] ?? 0, tops[k] ?? 0));
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

/** 50 + 25·log2((cur + 1)/(prev + 1)), clamped 0–100. */
export function momentumOf(cur: number, prev: number): number {
  return clamp(50 + 25 * Math.log2((cur + 1) / (prev + 1)), 0, 100);
}

export type MomentumBasis = "posts" | "articles" | "none";

/** [momentum, basis, n 6 h, n same 6 h yesterday]: posts, else articles, else neutral 50. */
export function momentumFrom(
  posts: [number, number],
  articles: [number, number],
  minVolume: number,
): [number, MomentumBasis, number, number] {
  for (const [basis, [cur, prev]] of [["posts", posts], ["articles", articles]] as const) {
    if (cur + prev >= minVolume) return [momentumOf(cur, prev), basis, cur, prev];
  }
  return [50, "none", posts[0], posts[1]];
}

export interface VmInputs {
  /** 0–100 viral index */
  viralIndex: number;
  /** 0–100 momentum (50 when there is no volume) */
  momentum: number;
  /** bonus points for a scheduled trigger (default 0) */
  triggerBonus?: number;
}

export function computeVm(
  { viralIndex, momentum, triggerBonus = 0 }: VmInputs,
  cal: Pick<ViralCalibration, "wViral"> = DEFAULT_VIRAL_CALIBRATION,
): number {
  const raw = cal.wViral * viralIndex + (1 - cal.wViral) * momentum + triggerBonus;
  return Math.round(clamp(raw, 0, 100) * 10) / 10;
}

/** Estimate (*) for a set of articles that is not an issue (score.py estimate_vm): the viral index alone. */
export function estimateVm(articles: number, topArticles: number, posts = 0, topPosts = 0): number | null {
  if (!articles || !topArticles) return null;
  return Math.round(viralIndex({ articles, posts }, { articles: topArticles, posts: topPosts }) * 10) / 10;
}

/** VM delta vs previous edition; null when either side is missing. */
export function vmDelta(vm: number | null | undefined, prev: number | null | undefined): number | null {
  if (vm === null || vm === undefined || prev === null || prev === undefined) return null;
  return Math.round((vm - prev) * 10) / 10;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Normalizers for loose input (seed JSON, pipeline). Return null when unrecognized. */
export function normalizeTier(v: unknown): Tier | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (["grey", "gray", "abu", "abu-abu", "rendah", "normal"].includes(s)) return "grey";
  if (["gold", "emas", "kuning", "sedang", "amber"].includes(s)) return "gold";
  if (["red", "merah", "tinggi"].includes(s)) return "red";
  return null;
}

export function normalizeLevel(v: unknown): Level | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (s.startsWith("waspada") || s === "l1" || s === "1") return "waspada";
  if (s.startsWith("siaga") || s === "l2" || s === "2") return "siaga";
  if (s.startsWith("krisis") || s === "l3" || s === "3") return "krisis";
  return null;
}
