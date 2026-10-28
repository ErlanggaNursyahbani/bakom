import type { NextRequest } from "next/server";
import { loadPengaturan } from "@/lib/admin/pages";
import { getApiUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";
import { notFoundJson, unauthorized } from "@/lib/olr/admin";
import { olrJson } from "@/lib/olr/data";

/** OLR: /admin/pengaturan (Sistem area, else 404; `readOnly` without ubah_pengaturan). The page audits the view. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return unauthorized();
  if (!canOpenSystemArea(user)) return notFoundJson();
  return olrJson(req, await loadPengaturan(user, { audit: false }));
}
