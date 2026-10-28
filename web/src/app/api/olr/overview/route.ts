import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { OLR_BUNDLE } from "@/lib/olr/bundle";
import { olrJson } from "@/lib/olr/http";

/** OLR: everything Command Overview renders (day or range: ?d= / ?r= / ?from&to), in one OlrOverview. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const raw = req.nextUrl.searchParams.get("d");
  if (raw && !parseDateParam(raw)) return NextResponse.json({ error: "Tanggal tidak valid" }, { status: 400 });
  return olrJson(req, await OLR_BUNDLE.overview.payload(user, req.nextUrl.searchParams));
}
