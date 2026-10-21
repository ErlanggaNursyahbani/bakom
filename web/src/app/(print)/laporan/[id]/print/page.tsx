import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { PrintDocument } from "@/components/reports/PrintDocument";
import { buttonClass } from "@/components/ui";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { first, type Params, type SearchParams } from "@/lib/page";
import { getBrief, getVersionSections, shownVersion } from "@/lib/queries/reports";
import { readWatermark } from "@/lib/reports/tokens";
import "./print.css";

export const metadata: Metadata = { title: "Cetak brief" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A4 print view. With `?wm=` (minted by the PDF route) it renders that download's watermark;
 * otherwise it is an on-screen preview watermarked with the viewer and "PRATINJAU".
 */
export default async function LaporanPrintPage({ params, searchParams }: { params: Params<"id">; searchParams: SearchParams }) {
  const user = await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const brief = await getBrief(id);
  if (!brief) notFound();

  const token = readWatermark(env().SESSION_SECRET, first((await searchParams).wm), id);
  const wm = token && token.e === user.email ? { email: token.e, at: new Date(token.t), id: token.i } : null;
  if (!wm) await auditView(user.id, `/laporan/${id}/print`, { version: brief.currentVersion });

  const version = shownVersion(brief);
  const sections = await getVersionSections(id, version);

  return (
    <div className="print-root">
      {!wm && (
        <nav className="pr-toolbar" aria-label="Pratinjau cetak">
          <Link href={`/laporan/${id}`} className={buttonClass("ghost", "sm")}>
            <ArrowLeft aria-hidden className="size-4" /> Kembali ke editor
          </Link>
          <a href={`/api/laporan/${id}/pdf`} className={buttonClass("primary", "sm")}>
            <Download aria-hidden className="size-4" /> Unduh PDF bertanda air
          </a>
        </nav>
      )}
      <PrintDocument brief={brief} version={version} sections={sections} watermark={wm ?? { email: user.email, at: new Date(), id: "PRATINJAU" }} />
    </div>
  );
}
