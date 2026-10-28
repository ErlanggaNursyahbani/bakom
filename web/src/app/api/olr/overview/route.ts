import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { overviewDay, shell, olrJson } from "@/lib/olr/data";
import { parseDateParam } from "@/lib/format";

/** OLR test: everything Command Overview (day mode) and its shell render, in one OlrOverview. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const raw = req.nextUrl.searchParams.get("d");
  const d = parseDateParam(raw ?? undefined) ?? undefined;
  if (raw && !d) return NextResponse.json({ error: "Tanggal tidak valid" }, { status: 400 });
  const [sh, day] = await Promise.all([shell(user, { d }), overviewDay(d)]);
  return olrJson(req, { shell: sh, day });
}
