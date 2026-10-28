import type { Metadata } from "next";
import { LogView } from "@/components/admin/views/LogView";
import { requireCapability } from "@/lib/auth";
import { loadLog } from "@/lib/admin/pages";
import type { SearchParams } from "@/lib/page";

export const metadata: Metadata = { title: "Log Audit" };

export default async function AdminLogPage({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireCapability("lihat_log_audit");
  return <LogView {...await loadLog(admin, await searchParams)} />;
}
