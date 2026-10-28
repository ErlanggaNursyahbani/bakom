import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "@/lib/auth";
import { changePassword, logoutAll, restartMfa, revokeSession, type ProfileResult } from "@/lib/admin/profile";
import { actionJson, jsonForm, notFoundJson, profileSession, unauthorized } from "@/lib/olr/admin";

/** The server actions of lib/admin/profile-actions.ts. */
const ACTIONS: Record<string, (session: Session, form: FormData) => Promise<ProfileResult>> = {
  "change-password": changePassword,
  "restart-mfa": restartMfa,
  "revoke-session": revokeSession,
  "logout-all": (session) => logoutAll(session),
};

/**
 * OLR: POST /api/olr/actions/profil/<action> {form fields}: the same session check (temporary password allowed),
 * validation, rate limits and audit. `redirect` in the result = where the server action redirects.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const session = await profileSession();
  if (!session) return unauthorized();
  const { action } = await params;
  const run = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
  if (!run) return notFoundJson();
  const form = await jsonForm(req);
  if (form instanceof NextResponse) return form;
  return actionJson(await run(session, form));
}
