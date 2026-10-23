import type { Metadata } from "next";
import { PageHeader, SourcePending } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Organisasi Deputi I" };

/** Placeholder for module 8 until the Organisasi Deputi I page lands. */
export default async function OrgPage() {
  await requireUser();
  return (
    <>
      <PageHeader eyebrow="Bidang Strategi dan Sistem Komunikasi" title="Organisasi Deputi I dan penugasan tindak lanjut" />
      <SourcePending what="Matriks penugasan & follow-up" />
    </>
  );
}
