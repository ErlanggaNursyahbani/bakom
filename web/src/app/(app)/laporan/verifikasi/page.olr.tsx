"use client";

import { useSearchParams } from "next/navigation";
import { OLR_REPORT_ACTIONS } from "@/components/olr/laporan/actions";
import { ReportActionsContext } from "@/components/reports/ReportActions";
import { StepUpForm } from "@/components/reports/StepUpForm";
import { Card, PageHeader } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrLaporanVerifikasi } from "@/lib/olr/types";

// OLR build: (app)/laporan/verifikasi/page.tsx in the browser. GET /api/olr/laporan/verifikasi checks the session and
// ?next= (server-side stepUpNext); the code goes to /api/olr/actions/laporan-step-up, which sets the step-up cookie.

/** MFA step-up before a PDF download when the last authentication is older than 10 minutes. */
export default function VerifikasiPage() {
  const next = useSearchParams().get("next");
  const q = useOlr<OlrLaporanVerifikasi>(`/api/olr/laporan/verifikasi${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return (
    <>
      <PageHeader
        eyebrow="Laporan · Unduh PDF"
        title="Masukkan kode autentikator untuk mengunduh dokumen terbatas."
        description="Unduhan PDF meminta verifikasi ulang bila masuk terakhir lebih dari 10 menit lalu. Setiap unduhan diberi tanda air nama Anda dan tercatat di log audit."
      />
      {q.data === undefined ? (
        <PageSkeleton />
      ) : (
        <Card className="max-w-lg">
          <ReportActionsContext value={OLR_REPORT_ACTIONS}>
            <StepUpForm next={q.data.next} backHref={q.data.back} />
          </ReportActionsContext>
        </Card>
      )}
    </>
  );
}
