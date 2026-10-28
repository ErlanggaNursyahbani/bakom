import { NextResponse, type NextRequest } from "next/server";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { laporanPage, laporanUser } from "@/lib/olr/laporan";

/** OLR: everything /laporan renders, in one OlrLaporan. ?d= / ?r= / ?from&to, ?tab=, ?laporan=. */
export async function GET(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const sp = req.nextUrl.searchParams;
  return olrJson(req, await laporanPage(user, { ...rangeParams(req), tab: sp.get("tab") ?? undefined, laporan: sp.get("laporan") ?? undefined }));
}
