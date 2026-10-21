import type { Metadata } from "next";
import { StepUpForm } from "@/components/reports/StepUpForm";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { first, type SearchParams } from "@/lib/page";
import { stepUpNext } from "@/lib/reports/tokens";

export const metadata: Metadata = { title: "Verifikasi unduhan" };

/** MFA step-up before a PDF download when the last authentication is older than 10 minutes. */
export default async function VerifikasiPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const next = stepUpNext(first((await searchParams).next));
  const back = next.replace(/^\/api/, "").replace(/\/pdf$/, "");
  return (
    <>
      <PageHeader
        eyebrow="Laporan · Unduh PDF"
        title="Masukkan kode autentikator untuk mengunduh dokumen terbatas."
        description="Unduhan PDF meminta verifikasi ulang bila masuk terakhir lebih dari 10 menit lalu. Setiap unduhan diberi tanda air nama Anda dan tercatat di log audit."
      />
      <Card className="max-w-lg">
        <StepUpForm next={next} backHref={back} />
      </Card>
    </>
  );
}
