import { Placeholder } from "@/components/Placeholder";
import { requireAdmin } from "@/lib/auth";

// Owner: admin-system
export default async function AdminPenggunaPage() {
  await requireAdmin();
  return <Placeholder title="Pengguna" question="Siapa punya akses?" owner="admin-system" />;
}
