import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { klPage } from "@/lib/olr/kl";
import type { OlrKl } from "@/lib/olr/types";

/** OLR: everything K/L Watch renders (all tabs), in one OlrKl. ?d= / ?r= / ?from&to. Drawers: /api/olr/kl/detail. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, { page: await klPage(rangeParams(req)) } as OlrKl);
}
