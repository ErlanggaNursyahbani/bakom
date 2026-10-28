import type { Metadata } from "next";
import { KesehatanView } from "@/components/admin/views/KesehatanView";
import { requireCapability } from "@/lib/auth";
import { loadKesehatan } from "@/lib/admin/pages";

export const metadata: Metadata = { title: "Kesehatan Sistem" };

export default async function AdminKesehatanPage() {
  const admin = await requireCapability("lihat_log_audit");
  return <KesehatanView {...await loadKesehatan(admin)} />;
}
