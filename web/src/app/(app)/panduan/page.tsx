import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Knowledge Management" };

// Owner: revamp module agent (Knowledge Management). Shell + title only until the module is built.
export default async function PanduanPage() {
  await requireUser();
  return (
    <PageHeader
      eyebrow="Panduan & referensi"
      title="Knowledge Management"
      description="Level eskalasi, cara menghitung Viral Meter, dan glosarium istilah yang dipakai di COMINT."
    />
  );
}
