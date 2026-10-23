import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { getDailyPdf } from "@/lib/queries/daily-reports";
import { attachment, canSeeDaily, isDailyKind } from "./daily";

const CHUNK = 256 * 1024;

/**
 * GET handler body for /api/laporan/harian/pdf?jenis=&tanggal= (served by the brief PDF route): the stored PDF (no rendering, so it works on
 * Vercel), streamed in chunks. unduh_pdf, Viewer published only; every download is audited.
 */
export async function serveDaily(req: NextRequest, rawKind: string, rawDate: string | null): Promise<NextResponse> {
  const back = new NextResponse(null, {
    status: 303,
    headers: { Location: "/laporan#laporan-harian" },
  });
  const notFound = NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
  const date = rawDate === null ? null : parseDateParam(rawDate);
  if (!isDailyKind(rawKind) || (rawDate !== null && !date)) return notFound;
  // Same rule as the brief downloads: a link followed from another site neither downloads nor writes an entry.
  if (req.headers.get("sec-fetch-site") === "cross-site") return back;

  const user = await getApiUser({ capability: "unduh_pdf" });
  if (!user)
    return new NextResponse(null, {
      status: 303,
      headers: { Location: "/login?next=%2Flaporan" },
    });
  const report = await getDailyPdf(rawKind, date);
  if (!report || !canSeeDaily(user, report.status)) return notFound;

  await writeAudit({
    actorId: user.id,
    action: "report.download",
    targetType: "generated_report",
    targetId: String(report.id),
    meta: {
      kind: report.kind,
      date: report.editionDate,
      status: report.status,
      bytes: report.sizeBytes,
      latest: date === null,
    },
  });

  const pdf = report.pdf;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < pdf.byteLength; i += CHUNK) c.enqueue(pdf.subarray(i, i + CHUNK));
      c.close();
    },
  });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachment(report.filename),
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}
