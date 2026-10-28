import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { laporanUser } from "@/lib/olr/laporan";
import type { OlrLaporanHref } from "@/lib/olr/types";
import { generateReportHref } from "@/lib/reports/job-ops";

const schema = z.record(z.string(), z.string());

/** OLR: Generate laporan (generateReportAction; buat_draf_laporan). Queues the job; answers where the action would redirect. */
export async function POST(req: NextRequest) {
  const user = await laporanUser("buat_draf_laporan");
  if (user instanceof NextResponse) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const f = parsed.data;
  return NextResponse.json({ href: await generateReportHref(user, { jenis: f.jenis, d: f.d, isu: f.isu, topik: f.topik }) } satisfies OlrLaporanHref);
}
