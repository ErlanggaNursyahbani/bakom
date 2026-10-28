import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, presidenPage, rangeParams } from "@/lib/olr/data";
import type { OlrPresiden } from "@/lib/olr/types";

/** OLR: everything President Watch renders (both persons), in one OlrPresiden. ?d= / ?r= / ?from&to. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, { page: await presidenPage(rangeParams(req)) } as OlrPresiden);
}
