import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { overviewDay, olrJson } from "@/lib/olr/data";
import { parseDateParam } from "@/lib/format";
import type { OlrOverview } from "@/lib/olr/types";

/** OLR: everything Command Overview (day mode) renders, in one OlrOverview. The shell comes from /api/olr/shell. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const raw = req.nextUrl.searchParams.get("d");
  const d = parseDateParam(raw ?? undefined) ?? undefined;
  if (raw && !d) return NextResponse.json({ error: "Tanggal tidak valid" }, { status: 400 });
  return olrJson(req, { day: await overviewDay(d) } as OlrOverview);
}
