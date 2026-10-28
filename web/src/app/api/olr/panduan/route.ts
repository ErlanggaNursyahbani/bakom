import type { NextRequest } from "next/server";
import { loadPanduan } from "@/lib/admin/pages";
import { getApiUser } from "@/lib/auth";
import { unauthorized } from "@/lib/olr/admin";
import { olrJson } from "@/lib/olr/data";

/** OLR: /panduan (Knowledge Management; any signed-in user). */
export async function GET(req: NextRequest) {
  if (!(await getApiUser())) return unauthorized();
  return olrJson(req, await loadPanduan());
}
