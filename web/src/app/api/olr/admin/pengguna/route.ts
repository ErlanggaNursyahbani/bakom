import type { NextRequest } from "next/server";
import { loadPengguna } from "@/lib/admin/pages";
import { can, getApiUser } from "@/lib/auth";
import { notFoundJson, unauthorized } from "@/lib/olr/admin";
import { olrJson } from "@/lib/olr/data";

/** OLR: /admin/pengguna (kelola_pengguna, else 404) with the ?item= user's activity. The page audits the view. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return unauthorized();
  if (!can(user, "kelola_pengguna")) return notFoundJson();
  return olrJson(req, await loadPengguna(user, req.nextUrl.searchParams.get("item") ?? undefined, { audit: false }));
}
