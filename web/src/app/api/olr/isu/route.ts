import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { OLR_BUNDLE } from "@/lib/olr/bundle";
import { olrJson } from "@/lib/olr/http";

/** OLR: /isu in one OlrIsu. ?d= / ?r= / ?from&to, ?step=, ?q= (profiling), ?item= (drawer). No audit (the page audits). */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, await OLR_BUNDLE.isu.payload(user, req.nextUrl.searchParams));
}
