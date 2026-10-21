import { z } from "zod";

/**
 * Server environment, validated lazily (first call) so `next build` does not
 * require secrets unless a code path actually needs them.
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET minimal 32 karakter"),
  TOTP_ENC_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOTP_ENC_KEY harus 32 byte (base64)"),
  APP_URL: z.string().url().optional(),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
}).refine((e) => !(e.NODE_ENV === "production" && e.COOKIE_SECURE === "false"), {
  message: "COOKIE_SECURE=false tidak diizinkan di production",
  path: ["COOKIE_SECURE"],
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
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
