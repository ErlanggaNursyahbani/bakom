import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfilView } from "@/components/admin/views/ProfilView";
import { getSession, requireUser } from "@/lib/auth";
import { loadProfil } from "@/lib/admin/pages";

export const metadata: Metadata = { title: "Profil & keamanan" };

export default async function ProfilPage() {
  await requireUser({ allowTemporaryPassword: true });
  const session = await getSession();
  if (!session) redirect("/login");
  return <ProfilView {...await loadProfil(session)} />;
}
