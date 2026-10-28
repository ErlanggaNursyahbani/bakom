import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams, shell } from "@/lib/olr/data";

/** OLR: everything AppShell renders (OlrShell) for the URL's ?d= / ?r= / ?from&to. Fetched once, again on a date change. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, await shell(user, rangeParams(req)));
}
