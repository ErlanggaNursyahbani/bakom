import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { mapHeadlines, olrJson, rangeParams } from "@/lib/olr/data";

/** OLR: newest headlines of one province on one map layer (?d= or ?r= / ?from&to, &layer=&prov=), loaded when its drawer opens. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("d");
  const d = parseDateParam(raw ?? undefined) ?? undefined;
  const layer = sp.get("layer");
  const prov = sp.get("prov");
  if ((raw && !d) || !layer || !prov) return NextResponse.json({ error: "Parameter tidak valid" }, { status: 400 });
  const headlines = await mapHeadlines(rangeParams(req), layer, prov);
  if (!headlines) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, headlines);
}
