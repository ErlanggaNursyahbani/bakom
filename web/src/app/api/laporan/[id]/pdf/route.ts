import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getApiUser, getSession } from "@/lib/auth";
import { canDownloadBrief } from "@/lib/auth/capabilities";
import { env } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { footerTemplate } from "@/lib/pdf/footer";
import { PdfBusyError, renderPdf } from "@/lib/pdf/render";
import { getBrief, shownVersion } from "@/lib/queries/reports";
import { hasFreshAuth } from "@/lib/reports/fresh-auth";
import { PRINT_TOKEN_HEADER, signPrintToken } from "@/lib/reports/tokens";
import { reportLabel } from "@/lib/reports/quick";
import { canView } from "@/lib/reports/workflow";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fileName(title: string, version: number): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[–—]/g, "-") // "16–22 Okt" stays readable instead of "1622"
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${slug || "brief"}-v${version}.pdf`;
}

/**
 * Watermarked PDF of /laporan/[id]/print. Needs authentication within the last 10 minutes
 * (else → MFA step-up), and every download is written to the audit log.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  // Relative Location keeps the host the browser used (req.url may name another host, which loses the cookie).
  const go = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } });
  if (!UUID.test(rawId)) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  const id = rawId.toLowerCase(); // canonical form: the print path, its token and the audit all use it

  // A GET link can be followed from another site (SameSite=Lax sends the cookie on top-level
  // navigation): don't let that start a render or write a download entry.
  if (req.headers.get("sec-fetch-site") === "cross-site") return go(`/laporan/${id}`);

  const [user, session] = await Promise.all([getApiUser({ capability: "unduh_pdf" }), getSession()]);
  if (!user || !session) return go(`/login?next=${encodeURIComponent(`/laporan/${id}`)}`);
  const brief = await getBrief(id);
  if (!brief || !canView(brief, user)) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  if (!canDownloadBrief(user, brief.status)) {
    return NextResponse.json({ error: "Peran Anda hanya dapat mengunduh laporan yang sudah terbit" }, { status: 403 });
  }
  if (!(await hasFreshAuth(session))) return go(`/laporan/verifikasi?next=${encodeURIComponent(`/api/laporan/${id}/pdf`)}`);

  const version = shownVersion(brief);
  const downloadId = randomUUID();
  const at = Date.now();
  const printToken = signPrintToken(env().SESSION_SECRET, { e: user.email, b: id, v: version, i: downloadId, t: at });
  // Production: the renderer container reaches web at its internal URL (PDF_RENDER_BASE_URL=http://web:3000).
  const base = process.env.PDF_RENDER_BASE_URL || req.nextUrl.origin;

  let pdf: Uint8Array;
  try {
    pdf = await renderPdf({
      url: `${base}/laporan/${id}/print`,
      headers: { [PRINT_TOKEN_HEADER]: printToken },
      footerHtml: footerTemplate({
        product: reportLabel(brief.kind, brief.provenance),
        dataAsOf: fmtDateTime(brief.asOf ?? brief.editionAsOf),
        email: user.email,
        downloadedAt: fmtDateTime(at),
        downloadId,
      }),
    });
  } catch (err) {
    if (err instanceof PdfBusyError) return go(`/laporan/${id}?pdf=sibuk`);
    console.error("[reports] PDF render failed", err);
    await writeAudit({
      actorId: user.id,
      action: "brief.download_failed",
      targetType: "brief",
      targetId: id,
      meta: { downloadId, version, error: (err as Error).message.slice(0, 200) },
    });
    return go(`/laporan/${id}?pdf=gagal`);
  }

  await writeAudit({
    actorId: user.id,
    action: "brief.download",
    targetType: "brief",
    targetId: id,
    meta: { downloadId, version, status: brief.status, bytes: pdf.byteLength },
  });

  return new NextResponse(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName(brief.title, version)}"`,
      "Cache-Control": "private, no-store",
      "X-Download-Id": downloadId,
    },
  });
}
