import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { shellSnapshot } from "@/lib/queries/shell";

/** Top-bar status, alert ticker and sidebar signals for one edition (`?d=YYYY-MM-DD`), so the shell follows the picker. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const date = parseDateParam(req.nextUrl.searchParams.get("d") ?? undefined);
  if (!date) return NextResponse.json({ error: "Tanggal tidak valid" }, { status: 400 });
  const data = await shellSnapshot(date);
  if (!data) return NextResponse.json({ error: "Edisi tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ data });
}
