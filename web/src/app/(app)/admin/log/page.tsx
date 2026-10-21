import { Placeholder } from "@/components/Placeholder";
import { requireAdmin } from "@/lib/auth";

// Owner: admin-system
export default async function AdminLogPage() {
  await requireAdmin();
  return <Placeholder title="Log audit" question="Siapa melakukan apa, kapan?" owner="admin-system" />;
}
