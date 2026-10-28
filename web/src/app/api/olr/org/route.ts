import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { orgPage } from "@/lib/olr/org";
import type { OlrOrg } from "@/lib/olr/types";

/** OLR: the Organisasi Deputi I matrix of the selected edition, in one OlrOrg. ?d= / ?r= / ?from&to. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, { page: await orgPage(user, rangeParams(req)) } as OlrOrg);
}
