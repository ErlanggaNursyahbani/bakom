import type { NextRequest } from "next/server";
import { loadKesehatan } from "@/lib/admin/pages";
import { can, getApiUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";
import { notFoundJson, unauthorized } from "@/lib/olr/admin";
import { olrJson } from "@/lib/olr/data";

/** OLR: /admin/kesehatan (Sistem area + lihat_log_audit, else 404 like the page). The page audits the view. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return unauthorized();
  if (!canOpenSystemArea(user) || !can(user, "lihat_log_audit")) return notFoundJson();
  return olrJson(req, await loadKesehatan(user, { audit: false }));
}
