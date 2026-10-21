import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { PrintDocument } from "@/components/reports/PrintDocument";
import { buttonClass } from "@/components/ui";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import type { Params } from "@/lib/page";
import { getBrief, getVersionSections, shownVersion } from "@/lib/queries/reports";
import { PRINT_TOKEN_HEADER, readPrintToken } from "@/lib/reports/tokens";
import { canView } from "@/lib/reports/workflow";
import "./print.css";

export const metadata: Metadata = { title: "Cetak brief" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A4 print view. The PDF renderer calls it with a print token header (minted by the PDF route, ≤60 s,
 * bound to brief id + version) and no session; the token carries that download's watermark.
 * Without a token it is an on-screen preview for a signed-in user, watermarked "PRATINJAU".
 */
export default async function LaporanPrintPage({ params }: { params: Params<"id"> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const token = readPrintToken(env().SESSION_SECRET, (await headers()).get(PRINT_TOKEN_HEADER), id);
  const viewer = token ? null : await requireUser();
  const brief = await getBrief(id);
  // A token is only minted by the PDF route after the same canView check.
  if (!brief || (viewer && !canView(brief, viewer))) notFound();

  const version = shownVersion(brief);
  let watermark;
  if (token) {
    if (token.v !== version) notFound(); // the brief changed after the PDF route minted the token
    watermark = { email: token.e, at: new Date(token.t), id: token.i };
  } else {
    await auditView(viewer!.id, `/laporan/${id}/print`, { version: brief.currentVersion });
    watermark = { email: viewer!.email, at: new Date(), id: "PRATINJAU" };
  }
  const sections = await getVersionSections(id, version);

  return (
    <div className="print-root">
      {!token && (
        <nav className="pr-toolbar" aria-label="Pratinjau cetak">
          <Link href={`/laporan/${id}`} className={buttonClass("ghost", "sm")}>
            <ArrowLeft aria-hidden className="size-4" /> Kembali ke editor
          </Link>
          <a href={`/api/laporan/${id}/pdf`} className={buttonClass("primary", "sm")}>
            <Download aria-hidden className="size-4" /> Unduh PDF bertanda air
          </a>
        </nav>
      )}
      <PrintDocument brief={brief} version={version} sections={sections} watermark={watermark} />
    </div>
  );
}
