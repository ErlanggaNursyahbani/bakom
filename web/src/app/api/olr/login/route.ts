import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requestIp } from "@/lib/audit";
import { passwordLogin } from "@/lib/auth/login";
import type { OlrLoginResponse } from "@/lib/olr/types";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
  remember: z.boolean().optional(),
});

/** OLR test: the login form's password step as JSON (same rate limit, audit and demo mode). Sets the session cookie. */
export async function POST(req: NextRequest) {
  // JSON only: a cross-site form post cannot send it without a CORS preflight.
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Gunakan application/json" }, { status: 415 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Masukkan email dan kata sandi yang valid." }, { status: 400 });
  const { email, password, remember = false } = parsed.data;
  const result = await passwordLogin(email, password, remember, {
    ip: await requestIp(),
    userAgent: req.headers.get("user-agent"),
  });
  if (!result.ok) {
    if (result.reason === "locked")
      return NextResponse.json({ error: "Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit." }, { status: 429 });
    const error =
      result.reason === "temp_password_expired"
        ? "Kata sandi sementara sudah kedaluwarsa (72 jam). Minta admin membuat yang baru."
        : "Email atau kata sandi salah.";
    return NextResponse.json({ error }, { status: 401 });
  }
  const body: OlrLoginResponse = {
    ok: true,
    next: result.demo ? "done" : result.mfaEnabled ? "mfa" : "setup-mfa",
  };
  return NextResponse.json(body);
}
