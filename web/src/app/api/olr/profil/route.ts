import type { NextRequest } from "next/server";
import { loadProfil } from "@/lib/admin/pages";
import { profileSession, unauthorized } from "@/lib/olr/admin";
import { olrJson } from "@/lib/olr/data";

/** OLR: /profil (signed in with MFA; a temporary password is allowed, as on the page). */
export async function GET(req: NextRequest) {
  const session = await profileSession();
  if (!session) return unauthorized();
  return olrJson(req, await loadProfil(session));
}
