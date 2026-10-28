import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { isuPage } from "@/lib/olr/isu";

/** OLR: /isu in one OlrIsu. ?d= / ?r= / ?from&to, ?step=, ?q= (profiling), ?item= (drawer). No audit (the page audits). */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const extra = { step: sp.get("step") ?? undefined, q: sp.get("q") ?? undefined, item: sp.get("item") ?? undefined };
  return olrJson(req, await isuPage(user, rangeParams(req), extra));
}
