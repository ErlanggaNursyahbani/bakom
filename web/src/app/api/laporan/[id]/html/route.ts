import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getApiUser, getSession } from "@/lib/auth";
import { canDownloadBrief } from "@/lib/auth/capabilities";
import { fmtDateLong, fmtDateTime } from "@/lib/format";
import { getBrief, getVersionSections, shownVersion } from "@/lib/queries/reports";
import { hasFreshAuth } from "@/lib/reports/fresh-auth";
import { briefHtml, downloadName } from "@/lib/reports/html";
import { serveGenerated } from "@/lib/reports/generate-route";
import { readPeriod } from "@/lib/reports/period";
import { reportLabel } from "@/lib/reports/quick";
import { fmtCoverage } from "@/lib/range";
import { canView } from "@/lib/reports/workflow";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_NOTE = { draft: "DRAF — belum diajukan · bukan dokumen terbit.", in_review: "DRAF — menunggu persetujuan · bukan dokumen terbit." } as const;

let logo: Promise<string | null> | null = null;
/** The Bakom lockup as a data URI (read once); null when the file is not deployed with the function. */
function lockup(): Promise<string | null> {
  logo ??= readFile(path.join(process.cwd(), "public", "brand", "bakom-lockup.png"))
    .then((b) => `data:image/png;base64,${b.toString("base64")}`)
    .catch((err: unknown) => {
      console.warn(`[reports] lockup untuk HTML tidak terbaca: ${(err as Error).message}`);
      return null;
    });
  return logo;
}

/**
 * Self-contained HTML of a brief (same access rules as the PDF: recent authentication, Viewer only published
 * briefs). Every download is written to the audit log.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  // The "Generate laporan" preview (inline, sandboxed iframe): /api/laporan/generate/html?job=<id>
  if (rawId === "generate") return serveGenerated(req, "html");
  const go = (p: string) => new NextResponse(null, { status: 303, headers: { Location: p } });
  if (!UUID.test(rawId)) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  const id = rawId.toLowerCase();
  if (req.headers.get("sec-fetch-site") === "cross-site") return go(`/laporan/${id}`);

  const [user, session] = await Promise.all([getApiUser({ capability: "unduh_pdf" }), getSession()]);
  if (!user || !session) return go(`/login?next=${encodeURIComponent(`/laporan/${id}`)}`);
  const brief = await getBrief(id);
  if (!brief || !canView(brief, user)) return NextResponse.json({ error: "Brief tidak ditemukan" }, { status: 404 });
  if (!canDownloadBrief(user, brief.status)) {
    return NextResponse.json({ error: "Peran Anda hanya dapat mengunduh laporan yang sudah terbit" }, { status: 403 });
  }
  if (!(await hasFreshAuth(session))) return go(`/laporan/verifikasi?next=${encodeURIComponent(`/api/laporan/${id}/html`)}`);

  const version = shownVersion(brief);
  const downloadId = randomUUID();
  const at = new Date();
  const period = readPeriod(brief.provenance);
  const html = briefHtml({
    title: brief.title,
    product: reportLabel(brief.kind, brief.provenance),
    dateline: `${period ? fmtCoverage(period.coverage) : `Edisi ${fmtDateLong(brief.editionDate)}`} · Data per ${fmtDateTime(brief.asOf ?? brief.editionAsOf)} · Versi ${version}`,
    classification: brief.classification,
    draftNote: brief.status === "published" ? null : DRAFT_NOTE[brief.status],
    sections: await getVersionSections(id, version),
    mark: `Diunduh ${user.email} · ${fmtDateTime(at)} · ID ${downloadId}`,
    logo: await lockup(),
  });

  await writeAudit({
    actorId: user.id,
    action: "brief.download",
    targetType: "brief",
    targetId: id,
    meta: { downloadId, version, status: brief.status, format: "html", bytes: Buffer.byteLength(html) },
  });

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="${downloadName(brief.title, version, "html")}"`,
      "Cache-Control": "private, no-store",
      "X-Download-Id": downloadId,
    },
  });
}
