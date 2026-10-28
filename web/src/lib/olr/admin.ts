import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getSession, type Session } from "@/lib/auth";

/** Server helpers of the Sistem / Profil OLR routes (api/olr/admin/*, api/olr/profil, api/olr/actions/{admin,profil}/*). */

export const unauthorized = () => NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
export const notFoundJson = () => NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });

/** Mutation results can carry a one-time temporary password: never cache them. */
export const actionJson = (body: unknown) => NextResponse.json(body, { headers: { "cache-control": "no-store" } });

/** The /profil session: fully signed in (password + MFA), a temporary password allowed (requireUser({ allowTemporaryPassword })). */
export async function profileSession(): Promise<Session | null> {
  const session = await getSession();
  return session?.mfaVerified && session.user.mfaEnabled ? session : null;
}

const MAX_BODY = 16_384;

/**
 * A mutation body as the FormData the server action would get. CSRF: JSON only (a cross-site form cannot send
 * application/json without a CORS preflight; the session cookie is SameSite=Lax). Values must be strings, as in a form.
 */
export async function jsonForm(req: NextRequest): Promise<FormData | NextResponse> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Gunakan application/json" }, { status: 415 });
  }
  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Permintaan terlalu besar" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || !Object.values(body).every((v) => typeof v === "string")) {
    return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(body as Record<string, string>)) form.set(k, v);
  return form;
}
