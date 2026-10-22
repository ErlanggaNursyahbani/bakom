import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "President Watch" };

// Owner: revamp module agent (President Watch). Shell + title only until the module is built.
export default async function PresidenPage() {
  await requireUser();
  return (
    <PageHeader
      eyebrow="Presiden & Wapres"
      title="President Watch"
      description="Viral Meter, volume berita, sentimen, topik teratas, dan pernyataan terbaru Presiden dan Wakil Presiden."
    />
  );
}
