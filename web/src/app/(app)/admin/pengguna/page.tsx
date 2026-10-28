import type { Metadata } from "next";
import { PenggunaView } from "@/components/admin/views/PenggunaView";
import { requireCapability } from "@/lib/auth";
import { loadPengguna } from "@/lib/admin/pages";
import { first, type SearchParams } from "@/lib/page";

export const metadata: Metadata = { title: "Pengguna" };

export default async function AdminPenggunaPage({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireCapability("kelola_pengguna");
  const sp = await searchParams;
  return <PenggunaView {...await loadPengguna(admin, first(sp.item))} sp={sp} />;
}
