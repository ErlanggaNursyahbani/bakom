import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/AuthForms";
import { getSession } from "@/lib/auth";
import { demoNoLogin } from "@/lib/auth/demo";
import { first, type SearchParams } from "@/lib/page";

export const metadata: Metadata = { title: "Masuk" };

const ERRORS: Record<string, string> = {
  mfa_locked: "Terlalu banyak kode salah. Silakan masuk ulang.",
};

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const session = await getSession();
  if (session?.mfaVerified) redirect("/");
  const err = first(sp.e);
  return (
    <>
      <h1 className="font-display text-[26px] leading-8 font-black text-fg">Masuk ke Command Center</h1>
      <p className="mt-1 mb-6 text-sm text-fg-muted">
        {demoNoLogin() ? "Mode demo: masuk dengan akun demo, tanpa kode MFA." : "Gunakan akun yang diberikan administrator."}
      </p>
      <LoginForm next={first(sp.next)} initialError={err ? ERRORS[err] : undefined} />
    </>
  );
}
