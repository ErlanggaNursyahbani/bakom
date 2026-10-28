import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { mediaPage } from "@/lib/olr/media";
import type { OlrMedia } from "@/lib/olr/types";

/** OLR: everything Media & Bukti renders, in one OlrMedia. Range params + ?cakupan= ?kronologi= ?bukti= ?analisis=. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const params = {
    ...rangeParams(req),
    cakupan: sp.get("cakupan") ?? undefined,
    kronologi: sp.get("kronologi") ?? undefined,
    bukti: sp.get("bukti") ?? undefined,
    analisis: sp.get("analisis") ?? undefined,
  };
  return olrJson(req, { page: await mediaPage(user.id, params) } as OlrMedia);
}
