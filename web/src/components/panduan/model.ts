/**
 * Knowledge Management (/panduan): the app's own rules written out from the live settings. Pure, unit-tested.
 */
import { z } from "zod";
import { fmtNumber } from "@/lib/format";
import { logRange, type ViralCalibration, type ViralConfig } from "@/lib/viral";

/** Pipeline constants that are not settings (pipeline/bakom_pipeline/score.py). */
export const PIPELINE_RULES = {
  triggerBonus: 5,
  triggerRatio: 3,
  triggerMinArticles: 10,
  momentumDays: 6,
  minBaselineDays: 3,
  minBaseDaily: 3,
  minLabelled: 10,
  minIssueArticles: 3,
} as const;

const n = (v: number, digits?: number) => fmtNumber(v, digits === undefined ? {} : { digits });

export interface LevelRule {
  code: string;
  level: "waspada" | "siaga" | "krisis";
  when: string;
}

/** L1–L3 as levelOf() in lib/viral.ts applies them, with the live `viral_meter` thresholds. */
export function levelRules(cfg: ViralConfig): LevelRule[] {
  return [
    {
      code: "L1",
      level: "waspada",
      when: "Viral Meter dan % kontra sudah terukur, tetapi tidak memenuhi aturan Siaga.",
    },
    {
      code: "L2",
      level: "siaga",
      when:
        `VM di atas ${n(cfg.siagaVmHigh)} dengan kontra minimal ${n(cfg.siagaKontraHigh)}%, ` +
        `atau VM minimal ${n(cfg.siagaVmMid)} dengan kontra minimal ${n(cfg.siagaKontraMid)}%.`,
    },
    {
      code: "L3",
      level: "krisis",
      when: "Tidak pernah dihitung otomatis: ditetapkan analis untuk edisi tertentu.",
    },
  ];
}

/** Rendah / Sedang / Tinggi bands as tierOf() applies them. */
export function tierBands(cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin">): { tier: "grey" | "gold" | "red"; range: string }[] {
  return [
    { tier: "grey", range: `0–${n(cfg.tierGoldMin)}` },
    { tier: "gold", range: `di atas ${n(cfg.tierGoldMin)} s.d. ${n(cfg.tierRedMin)}` },
    { tier: "red", range: `di atas ${n(cfg.tierRedMin)}` },
  ];
}

/** "VM = 17,7 + 82,4 × (0,50 × indeks viral + 0,50 × momentum) / 100 + bonus pemicu" */
export function formulaText(cal: Pick<ViralCalibration, "base" | "span" | "wViral">): string {
  return `VM = ${n(cal.base, 1)} + ${n(cal.span, 1)} × (${n(cal.wViral, 2)} × indeks viral + ${n(1 - cal.wViral, 2)} × momentum) / 100 + bonus pemicu`;
}

export function viralIndexText(cal: Pick<ViralCalibration, "wArticles">): string {
  return `Indeks viral = ${n(cal.wArticles, 2)} × skala(porsi berita) + ${n(1 - cal.wArticles, 2)} × skala(jangkauan media)`;
}

const pair = z.tuple([z.number(), z.number()]);
const exampleSchema = z.object({
  share: z.number(),
  reach: z.number(),
  refs: z.object({ share: pair, reach: pair }),
  articles: z.number(),
  outlets: z.number(),
  baseline: z.number().nullable(),
  viral_index: z.number(),
  momentum: z.number(),
  momentum_basis: z.string(),
  trigger_bonus: z.number(),
  calibration_version: z.number(),
});

export interface VmExample {
  share: number;
  reach: number;
  shareRefs: [number, number];
  reachRefs: [number, number];
  /** 0–100 log-scaled components, recomputed from the stored refs. */
  shareScore: number;
  reachScore: number;
  articles: number;
  outlets: number;
  baseline: number | null;
  viralIndex: number;
  momentum: number;
  /** "none" = no baseline yet, momentum fixed at 50. */
  momentumBasis: string;
  triggerBonus: number;
  calibrationVersion: number;
}

/** The components a pipeline snapshot stores in its provenance; null when the shape is not there. */
export function parseVmExample(provenance: unknown): VmExample | null {
  const p = exampleSchema.safeParse(provenance);
  if (!p.success) return null;
  const d = p.data;
  return {
    share: d.share,
    reach: d.reach,
    shareRefs: d.refs.share,
    reachRefs: d.refs.reach,
    shareScore: logRange(d.share, d.refs.share[0], d.refs.share[1]),
    reachScore: logRange(d.reach, d.refs.reach[0], d.refs.reach[1]),
    articles: d.articles,
    outlets: d.outlets,
    baseline: d.baseline,
    viralIndex: d.viral_index,
    momentum: d.momentum,
    momentumBasis: d.momentum_basis,
    triggerBonus: d.trigger_bonus,
    calibrationVersion: d.calibration_version,
  };
}
