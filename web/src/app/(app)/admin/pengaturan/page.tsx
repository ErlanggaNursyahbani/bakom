import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PengaturanView } from "@/components/admin/views/PengaturanView";
import { requireUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";
import { loadPengaturan } from "@/lib/admin/pages";

export const metadata: Metadata = { title: "Pengaturan" };

export default async function AdminPengaturanPage() {
  const admin = await requireUser();
  if (!canOpenSystemArea(admin)) notFound();
  return <PengaturanView {...await loadPengaturan(admin)} />;
}
