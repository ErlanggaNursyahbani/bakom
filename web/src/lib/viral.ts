/**
 * Viral Meter (VM) domain rules. Pure functions — thresholds come from the
 * `viral_meter` setting (see settings.ts `getViralConfig()`), never hardcoded at call sites;
 * the formula's calibration from the `viral_calibration` setting (`getSetting("viral_calibration")`).
 *
 * Mirrors pipeline/bakom_pipeline/score.py, which computes every stored VM (formula in
 * pipeline/README.md, Calibration); pipeline/tests/fixtures/vm_vectors.json pins both to the same numbers.
 * VM 0–100 = base + span × (wViral × viral index + (1 − wViral) × momentum) / 100 + trigger bonus.
 * Viral index = wArticles × logRange(article share) + (1 − wArticles) × logRange(outlet reach), each
 * against trailing reference values (`componentRefs`).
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

export interface ComponentCalibration {
  /** hi is never below this */
  floorHigh: number;
  /** [lo, hi] when the trailing history is too short */
  fallback: [number, number];
}

export interface ViralCalibration {
  historyDays: number;
  minHistoryDays: number;
  minHistoryPoints: number;
  lowPct: number;
  highPct: number;
  share: ComponentCalibration;
  reach: ComponentCalibration;
  wArticles: number;
  wViral: number;
  base: number;
  span: number;
}

/** Same numbers as score.py DEFAULT_CAL and db/migrations/015_viral_calibration.sql. */
export const DEFAULT_VIRAL_CALIBRATION: ViralCalibration = {
  historyDays: 30,
  minHistoryDays: 3,
  minHistoryPoints: 30,
  lowPct: 10,
  highPct: 95,
  share: { floorHigh: 0.06, fallback: [0.005, 0.15] },
  reach: { floorHigh: 0.08, fallback: [0.01, 0.2] },
  wArticles: 0.5,
  wViral: 0.5,
  base: 17.7,
  span: 82.4,
};

/** Linear interpolation between closest ranks (numpy's default). */
export function percentile(values: number[], p: number): number {
  const v = [...values].sort((a, b) => a - b);
  const k = ((v.length - 1) * p) / 100;
  const f = Math.floor(k);
  const c = Math.min(f + 1, v.length - 1);
  return v[f] + (v[c] - v[f]) * (k - f);
}

/** [lo, hi] for a component from its trailing per-issue-day values (`days` windows with data), or the fallback. */
export function componentRefs(
  history: number[],
  days: number,
  cal: ViralCalibration,
  kind: "share" | "reach",
): [number, number] {
  const c = cal[kind];
  const [lo, hi] =
    days < cal.minHistoryDays || history.length < cal.minHistoryPoints
      ? c.fallback
      : [percentile(history, cal.lowPct), Math.max(c.floorHigh, percentile(history, cal.highPct))];
  return [Math.min(lo, hi / 2), hi];
}

/** 0 at lo, 100 at hi, on a log scale, clamped. */
export function logRange(x: number, lo: number, hi: number): number {
  if (x <= 0) return 0;
  return clamp((Math.log(x / lo) / Math.log(hi / lo)) * 100, 0, 100);
}

/** 50 + 25·log2((cur + 1)/(base + 1)), clamped; null without a baseline of ≥ 3 articles/day. */
export function momentumOf(cur: number, base: number | null): number | null {
  if (base === null || base < 3) return null;
  return clamp(50 + 25 * Math.log2((cur + 1) / (base + 1)), 0, 100);
}

export interface VmInputs {
  /** 0–100 viral index */
  viralIndex: number;
  /** 0–100 momentum (50 when there is no baseline) */
  momentum: number;
  /** bonus points for a trigger event (default 0) */
  triggerBonus?: number;
}

export function computeVm(
  { viralIndex, momentum, triggerBonus = 0 }: VmInputs,
  cal: ViralCalibration = DEFAULT_VIRAL_CALIBRATION,
): number {
  const raw = cal.base + (cal.span * (cal.wViral * viralIndex + (1 - cal.wViral) * momentum)) / 100 + triggerBonus;
  return Math.round(clamp(raw, 0, 100) * 10) / 10;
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
