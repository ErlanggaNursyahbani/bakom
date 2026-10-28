import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { can } from "@/lib/auth";
import { laporanUser } from "@/lib/olr/laporan";
import { reviewDaily, withdrawDaily } from "@/lib/reports/job-ops";

const schema = z.object({ op: z.enum(["publish", "reject", "withdraw"]), id: z.number() });

/**
 * OLR: Laporan harian Terbitkan / Tolak (setujui_terbitkan_laporan) and Tarik (ajukan_laporan): publishDailyAction,
 * rejectDailyAction, withdrawDailyAction. Same checks and audit; answers DailyActionResult.
 */
export async function POST(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const { op, id } = parsed.data;
  if (!can(user, op === "withdraw" ? "ajukan_laporan" : "setujui_terbitkan_laporan")) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return NextResponse.json(op === "withdraw" ? await withdrawDaily(user, id) : await reviewDaily(user, id, op === "publish" ? "published" : "rejected"));
}
