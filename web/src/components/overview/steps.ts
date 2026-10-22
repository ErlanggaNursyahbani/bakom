/**
 * "Alur Daily Brief Lite": the eight views of Command Overview (/), in brief order, synced to ?step=.
 * Pure; unit-tested in steps.test.ts.
 */
export const STEPS = [
  { value: "ringkasan", label: "Ringkasan eksekutif" },
  { value: "media", label: "Media monitoring" },
  { value: "peta", label: "Peta isu · Viral Meter" },
  { value: "sentimen", label: "Sentimen" },
  { value: "tabel", label: "Tabel isu" },
  { value: "analisis", label: "Analisis & rekomendasi" },
  { value: "meter", label: "Meter detail" },
  { value: "bukti", label: "Bukti" },
] as const;

export type Step = (typeof STEPS)[number]["value"];

/** ?step= → a known step; anything else (missing, unknown, repeated) is the first one. */
export function parseStep(v: string | string[] | undefined): Step {
  const s = Array.isArray(v) ? v[0] : v;
  return STEPS.find((t) => t.value === s)?.value ?? STEPS[0].value;
}

export interface Shares {
  positif: number;
  netral: number;
  negatif: number;
  /** Labelled articles (the denominator). */
  labelled: number;
}

/** Labelled share per sentiment, whole %, summing to 100 (largest remainder); null when nothing is labelled. */
export function sentimentShares(c: { positif: number; netral: number; negatif: number }): Shares | null {
  const labelled = c.positif + c.netral + c.negatif;
  if (labelled === 0) return null;
  const keys = ["positif", "netral", "negatif"] as const;
  const raw = keys.map((k) => (c[k] / labelled) * 100);
  const floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, rem: v - floor[i] })).sort((a, b) => b.rem - a.rem);
  const out = [...floor];
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return { positif: out[0], netral: out[1], negatif: out[2], labelled };
}
