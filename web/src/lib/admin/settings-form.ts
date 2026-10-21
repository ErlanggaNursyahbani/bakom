import { z } from "zod";
import type { ViralConfig } from "@/lib/viral";

/** Form parsing + cross-field rules for /admin/pengaturan (pure). */

/** "55,5" or "55.5" -> 55.5; empty/invalid -> NaN (zod rejects it with a field message). */
export function parseFormNumber(v: FormDataEntryValue | null): number {
  if (typeof v !== "string" || !v.trim()) return Number.NaN;
  return Number(v.trim().replace(",", "."));
}

export const VIRAL_FIELDS = [
  "tierGoldMin",
  "tierRedMin",
  "siagaVmHigh",
  "siagaKontraHigh",
  "siagaVmMid",
  "siagaKontraMid",
] as const satisfies readonly (keyof ViralConfig)[];

export function viralFromForm(form: FormData): ViralConfig {
  return Object.fromEntries(VIRAL_FIELDS.map((k) => [k, parseFormNumber(form.get(k))])) as unknown as ViralConfig;
}

/** Rules the shared settings schema does not check; returns an Indonesian message or null. */
export function viralProblem(c: ViralConfig): string | null {
  for (const k of VIRAL_FIELDS) {
    if (!Number.isFinite(c[k]) || c[k] < 0 || c[k] > 100) return "Semua ambang harus angka 0–100.";
  }
  if (c.tierGoldMin >= c.tierRedMin) return "Batas tier Sedang harus di bawah batas tier Tinggi.";
  if (c.siagaVmMid > c.siagaVmHigh) return "VM aturan kedua (sedang) tidak boleh di atas VM aturan pertama (tinggi).";
  if (c.siagaKontraHigh < c.siagaKontraMid) {
    return "% kontra aturan pertama tidak boleh di bawah % kontra aturan kedua.";
  }
  return null;
}

/** Session timeouts, stored as settings key "session" (versioned like the other settings). */
export const sessionSchema = z
  .object({
    idleMinutes: z.number().int("Gunakan bilangan bulat.").min(5).max(240),
    absoluteHours: z.number().int("Gunakan bilangan bulat.").min(1).max(24),
  })
  .refine((v) => v.idleMinutes < v.absoluteHours * 60, "Batas idle harus lebih pendek dari batas absolut.");

export type SessionConfig = z.infer<typeof sessionSchema>;

export const SESSION_DEFAULTS: SessionConfig = { idleMinutes: 30, absoluteHours: 12 };
