import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MfaForm } from "@/components/auth/AuthForms";
import { getSession } from "@/lib/auth";
import { first, type SearchParams } from "@/lib/page";

export const metadata: Metadata = { title: "Verifikasi MFA" };

export default async function MfaPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mfaEnabled) redirect("/setup-mfa");
  if (session.mfaVerified) redirect("/");
  return (
    <>
      <h1 className="text-xl font-bold text-fg">Verifikasi dua langkah</h1>
      <p className="mt-1 mb-6 text-sm text-fg-muted">
        Masukkan kode dari aplikasi autentikator untuk <span className="font-semibold text-fg">{session.user.email}</span>.
      </p>
      <MfaForm next={first(sp.next)} />
    </>
  );
}
