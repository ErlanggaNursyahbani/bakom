import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { programPage } from "@/lib/olr/isu";

/** OLR: /program in one OlrProgram. ?d= / ?r= / ?from&to. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, await programPage(rangeParams(req)));
}
