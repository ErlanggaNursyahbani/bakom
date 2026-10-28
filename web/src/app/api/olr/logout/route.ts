import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { revokeCurrentSession } from "@/lib/auth/session";

/** OLR test: revoke the current session and clear the cookie (as logoutAction). */
export async function POST() {
  const session = await getSession();
  if (session) await writeAudit({ actorId: session.user.id, action: "auth.logout" });
  await revokeCurrentSession();
  return NextResponse.json({ ok: true });
}
