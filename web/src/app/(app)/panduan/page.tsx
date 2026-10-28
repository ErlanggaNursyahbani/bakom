import type { Metadata } from "next";
import { PanduanView } from "@/components/admin/views/PanduanView";
import { requireUser } from "@/lib/auth";
import { loadPanduan } from "@/lib/admin/pages";

export const metadata: Metadata = { title: "Knowledge Management" };

export default async function PanduanPage() {
  await requireUser();
  return <PanduanView {...await loadPanduan()} />;
}
