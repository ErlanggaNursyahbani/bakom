import { NextResponse, type NextRequest } from "next/server";
import { OLR_BUNDLE } from "@/lib/olr/bundle";
import { olrJson } from "@/lib/olr/http";
import { laporanUser } from "@/lib/olr/laporan";

/** OLR: everything /laporan renders, in one OlrLaporan. ?d= / ?r= / ?from&to, ?tab=, ?laporan=. */
export async function GET(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  return olrJson(req, await OLR_BUNDLE.laporan.payload(user, req.nextUrl.searchParams));
}
