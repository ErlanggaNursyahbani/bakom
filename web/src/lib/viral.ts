/**
 * Viral Meter (VM) domain rules. Pure functions — thresholds come from the
 * `viral_meter` setting (see settings.ts `getViralConfig()`), never hardcoded at call sites.
 *
 * VM 0–100 = 0,6 × viral index (log-normalized components) + 0,4 × momentum + trigger bonus.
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

export function tierOf(vm: number | null | undefined, cfg: ViralConfig = DEFAULT_VIRAL_CONFIG): Tier | null {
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

/** log-normalize a raw count to 0–100 against a reference maximum. */
export function logNormalize(value: number, refMax: number): number {
  if (value <= 0 || refMax <= 0) return 0;
  return clamp((Math.log1p(value) / Math.log1p(refMax)) * 100, 0, 100);
}

export interface VmInputs {
  /** 0–100, already log-normalized/combined viral index */
  viralIndex: number;
  /** 0–100 momentum */
  momentum: number;
  /** bonus points for a trigger event (default 0) */
  triggerBonus?: number;
}

export function computeVm({ viralIndex, momentum, triggerBonus = 0 }: VmInputs): number {
  const raw = 0.6 * viralIndex + 0.4 * momentum + triggerBonus;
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
