import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { can } from "@/lib/auth";
import { laporanUser } from "@/lib/olr/laporan";
import { reportJobState, reviewReportJob, submitReportJob } from "@/lib/reports/job-ops";

const schema = z.object({ op: z.enum(["state", "submit", "publish", "reject"]), id: z.number() });

/**
 * OLR: the Generate laporan preview (reportJobStateAction: {op: "state"} → JobState | null; submitReportJobAction,
 * publishReportJobAction, rejectReportJobAction → JobActionResult). Same capabilities, checks and audit.
 */
export async function POST(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const { op, id } = parsed.data;
  if (op === "state") return NextResponse.json({ state: await reportJobState(user, id) });
  const cap = op === "submit" ? "buat_draf_laporan" : "setujui_terbitkan_laporan";
  if (!can(user, cap)) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return NextResponse.json(op === "submit" ? await submitReportJob(user, id) : await reviewReportJob(user, id, op === "publish" ? "published" : "rejected"));
}
