import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { matchActor, parseProfileQuery } from "@/components/issues/actorDb";
import { profileHtml } from "@/components/issues/profileHtml";
import { writeAudit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { footerTemplate } from "@/lib/pdf/footer";
import { PdfBusyError, renderHtmlPdf } from "@/lib/pdf/render";
import { getActorProfile, loadActorData } from "@/lib/queries/actors";
import { resolvePageRange } from "@/lib/queries/range";

export const dynamic = "force-dynamic";

const Format = z.enum(["html", "pdf"]);

function fileName(name: string, ext: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `profil-${slug || "aktor"}.${ext}`;
}

/**
 * GET /api/isu/profil?q=<actor>&format=html|pdf (+ the page's ?d / ?r / ?from&to): the Profiling Report as a
 * self-contained HTML file or a PDF. Needs `profiling_aktor`; every download is audited.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const back = `/isu?${new URLSearchParams([...sp].filter(([k]) => k !== "format")).toString()}`;
  // A GET link can be followed from another site (SameSite=Lax sends the cookie): don't start a render from it.
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.redirect(new URL(back, req.nextUrl.origin), 303);

  const user = await getApiUser({ capability: "profiling_aktor" });
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });
  const q = parseProfileQuery(sp.get("q") ?? undefined);
  const format = Format.safeParse(sp.get("format"));
  if (!q || !format.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });

  const page = await resolvePageRange(Object.fromEntries(sp));
  if (!page) return NextResponse.json({ error: "Belum ada edisi" }, { status: 404 });
  const data = await loadActorData(page);
  const match = matchActor(data.actors, q);
  if (match.kind !== "found") return NextResponse.json({ error: "Aktor tidak ditemukan" }, { status: 404 });

  const report = await getActorProfile(data, match.actor);
  const downloadId = randomUUID();
  const at = new Date();
  const html = profileHtml(report, { email: user.email, downloadId, downloadedAt: at });
  const audit = (action: string, meta: Record<string, unknown>) =>
    writeAudit({ actorId: user.id, action, targetType: "actor", targetId: match.actor.key, meta: { format: format.data, downloadId, d: page.span.to, ...meta } });

  if (format.data === "html") {
    await audit("actor.profile_download", { bytes: html.length });
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName(match.actor.name, "html")}"`,
        "Cache-Control": "private, no-store",
        "X-Download-Id": downloadId,
      },
    });
  }

  let pdf: Uint8Array;
  try {
    pdf = await renderHtmlPdf({
      html,
      footerHtml: footerTemplate({
        product: "Profiling aktor",
        dataAsOf: fmtDateTime(data.window.to),
        email: user.email,
        downloadedAt: fmtDateTime(at),
        downloadId,
      }),
    });
  } catch (err) {
    const busy = err instanceof PdfBusyError;
    if (!busy) console.error("[isu] profile PDF render failed", err);
    await audit("actor.profile_download_failed", { error: (err as Error).message.slice(0, 200) });
    return NextResponse.json({ error: busy ? "Antrean PDF penuh, coba lagi sebentar." : "PDF gagal dibuat. Unduh HTML lalu cetak dari browser." }, { status: busy ? 503 : 500 });
  }
  await audit("actor.profile_download", { bytes: pdf.byteLength });
  return new NextResponse(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName(match.actor.name, "pdf")}"`,
      "Cache-Control": "private, no-store",
      "X-Download-Id": downloadId,
    },
  });
}
