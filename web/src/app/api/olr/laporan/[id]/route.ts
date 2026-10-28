import { NextResponse, type NextRequest } from "next/server";
import { olrJson } from "@/lib/olr/data";
import { laporanBrief, laporanUser } from "@/lib/olr/laporan";

/** OLR: one brief as /laporan/[id] renders it (?bandingkan=N opens the version diff). The page audits the view. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const body = await laporanBrief(user, (await params).id, req.nextUrl.searchParams.get("bandingkan") ?? undefined);
  if (!body) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  return olrJson(req, body);
}
