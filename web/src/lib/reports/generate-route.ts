import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { getReportJobFile } from "@/lib/queries/report-jobs";
import { attachment } from "./daily";
import { canSeeJob } from "./generate";

/**
 * GET body of /api/laporan/generate/pdf?job= and /api/laporan/generate/html?job= (served by the brief routes; the
 * Hobby plan caps functions). The stored PDF is a download and is audited. The HTML is the /laporan preview: shown
 * inline in a sandboxed iframe on our own page, never as a download (src/proxy.ts gives this one path its own CSP).
 */
export async function serveGenerated(req: NextRequest, format: "pdf" | "html"): Promise<NextResponse> {
  const notFound = NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
  const id = Number(req.nextUrl.searchParams.get("job"));
  if (!Number.isInteger(id) || id <= 0) return notFound;
  // Same rule as the other downloads: a link followed from another site neither downloads nor writes an entry.
  if (req.headers.get("sec-fetch-site") === "cross-site") return new NextResponse(null, { status: 303, headers: { Location: "/laporan" } });

  const user = await getApiUser({ capability: "unduh_pdf" });
  if (!user) return new NextResponse(null, { status: 303, headers: { Location: "/login?next=%2Flaporan" } });
  const job = await getReportJobFile(id, format);
  if (!job || !canSeeJob(user, job)) return notFound;

  if (format === "html") {
    return new NextResponse(job.body as string, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
  const pdf = job.body as Uint8Array;
  await writeAudit({
    actorId: user.id,
    action: "report_job.download",
    targetType: "report_job",
    targetId: String(job.id),
    meta: { kind: job.kind, date: job.editionDate, publication: job.publication, bytes: pdf.byteLength, sample: job.sample },
  });
  return new NextResponse(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachment(job.filename ?? "laporan.pdf"),
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}
