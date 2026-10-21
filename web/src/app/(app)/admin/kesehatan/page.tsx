import { Placeholder } from "@/components/Placeholder";
import { requireAdmin } from "@/lib/auth";

// Owner: admin-system
export default async function AdminKesehatanPage() {
  await requireAdmin();
  return <Placeholder title="Kesehatan sistem" question="Apakah data hari ini lengkap dan segar?" owner="admin-system" />;
}
