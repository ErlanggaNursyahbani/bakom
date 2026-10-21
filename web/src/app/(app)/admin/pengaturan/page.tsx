import { Placeholder } from "@/components/Placeholder";
import { requireAdmin } from "@/lib/auth";

// Owner: admin-system
export default async function AdminPengaturanPage() {
  await requireAdmin();
  return <Placeholder title="Pengaturan" question="Ambang Viral Meter dan aturan persetujuan" owner="admin-system" />;
}
