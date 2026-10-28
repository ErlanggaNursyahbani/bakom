import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { klDetail } from "@/lib/olr/kl";
import type { OlrKlDetail } from "@/lib/olr/types";

/** OLR: a K/L Watch drawer (?item= statement or ?ki= institution), validated and audited like the page. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const detail = await klDetail(user.id, rangeParams(req), sp.get("item"), sp.get("ki"));
  if (!detail) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, detail satisfies OlrKlDetail);
}
