import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { rangeParams } from "@/lib/olr/data";
import { mediaCluster } from "@/lib/olr/media";
import type { OlrMediaCluster } from "@/lib/olr/types";

/** OLR: the Media cluster drawer (?klaster= in ?cakupan=): 404 for an unknown cluster, else audits the view. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const klaster = sp.get("klaster");
  const ok = klaster ? await mediaCluster(user.id, { ...rangeParams(req), cakupan: sp.get("cakupan") ?? undefined }, klaster) : null;
  if (!ok) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ ok: true } satisfies OlrMediaCluster);
}
