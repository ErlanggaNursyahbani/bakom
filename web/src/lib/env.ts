import { z } from "zod";

/**
 * Server environment. Validated at server start by src/instrumentation.ts (fail fast), and lazily on first
 * call elsewhere, so `next build` does not need secrets.
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET minimal 32 karakter"),
  TOTP_ENC_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOTP_ENC_KEY harus 32 byte (base64)"),
  APP_URL: z.string().url().optional(),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  PDF_BROWSER_WS_ENDPOINT: z.string().url().optional(),
  PDF_RENDER_BASE_URL: z.string().url().optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
})
  .refine((e) => !(e.NODE_ENV === "production" && e.COOKIE_SECURE === "false"), {
    message: "COOKIE_SECURE=false tidak diizinkan di production",
    path: ["COOKIE_SECURE"],
  })
  .refine((e) => !e.PDF_BROWSER_WS_ENDPOINT || e.PDF_RENDER_BASE_URL, {
    message: "PDF_RENDER_BASE_URL wajib diisi bila PDF_BROWSER_WS_ENDPOINT diisi (renderer tidak bisa membuka domain publik)",
    path: ["PDF_RENDER_BASE_URL"],
  });

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  // BAKOM_DATABASE_URL wins over DATABASE_URL: the Vercel Neon integration locks DATABASE_URL (no Edit), so a
  // different database is pointed at through this one.
  const raw = process.env.BAKOM_DATABASE_URL ? { ...process.env, DATABASE_URL: process.env.BAKOM_DATABASE_URL } : process.env;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Konfigurasi environment tidak valid: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = null;
}
