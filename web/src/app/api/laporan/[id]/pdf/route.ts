import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getApiUser, getSession } from "@/lib/auth";
import { SESSION_COOKIE_DEV, SESSION_COOKIE_SECURE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { footerTemplate } from "@/lib/pdf/footer";
import { renderPdf } from "@/lib/pdf/render";
import { getBrief, shownVersion } from "@/lib/queries/reports";
import { hasFreshAuth } from "@/lib/reports/fresh-auth";
import { signWatermark } from "@/lib/reports/tokens";
import { KIND_LABEL } from "@/lib/reports/workflow";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fileName(title: string, version: number): string {
  const slug = title
    .normalize("NFKD")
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
  const { id } = await params;
  // Relative Location keeps the host the browser used (req.url may name another host, which loses the cookie).
  const go = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } });

  const [user, session] = await Promise.all([getApiUser(), getSession()]);
  if (!user || !session) return go(`/login?next=${encodeURIComponent(`/laporan/${id}`)}`);
  if (!UUID.test(id)) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  const brief = await getBrief(id);
  if (!brief) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  if (!(await hasFreshAuth(session))) return go(`/laporan/verifikasi?next=${encodeURIComponent(`/api/laporan/${id}/pdf`)}`);

  const version = shownVersion(brief);
  const downloadId = randomUUID();
  const at = Date.now();
  const wm = signWatermark(env().SESSION_SECRET, { e: user.email, b: id, i: downloadId, t: at });
  const base = process.env.BAKOM_PDF_BASE_URL || req.nextUrl.origin;
  const cookies = [SESSION_COOKIE_SECURE, SESSION_COOKIE_DEV]
    .map((name) => ({ name, value: req.cookies.get(name)?.value ?? "" }))
    .filter((c) => c.value);

  let pdf: Uint8Array;
  try {
    pdf = await renderPdf({
      url: `${base}/laporan/${id}/print?wm=${encodeURIComponent(wm)}`,
      cookies,
      footerHtml: footerTemplate({
        product: KIND_LABEL[brief.kind],
        dataAsOf: fmtDateTime(brief.asOf ?? brief.editionAsOf),
        email: user.email,
        downloadedAt: fmtDateTime(at),
        downloadId,
      }),
    });
  } catch (err) {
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
