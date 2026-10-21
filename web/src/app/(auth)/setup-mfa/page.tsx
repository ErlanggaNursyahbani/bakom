import type { Metadata } from "next";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { MfaSetupForm } from "@/components/auth/AuthForms";
import { getSession } from "@/lib/auth";
import { ensurePendingTotpSecret } from "@/lib/auth/mfa";
import { totpUri } from "@/lib/auth/totp";
import { first, type SearchParams } from "@/lib/page";

export const metadata: Metadata = { title: "Aktifkan MFA" };

export default async function SetupMfaPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mfaEnabled) redirect(session.mfaVerified ? "/" : "/login/mfa");

  const secret = await ensurePendingTotpSecret(session.user.id);
  const qr = await QRCode.toDataURL(totpUri(secret, session.user.email), { margin: 1, width: 200 });
  const grouped = secret.match(/.{1,4}/g)?.join(" ") ?? secret;

  return (
    <>
      <h1 className="text-xl font-bold text-fg">Aktifkan verifikasi dua langkah</h1>
      <p className="mt-1 mb-5 text-sm text-fg-muted">
        Wajib untuk semua akun. Pindai kode QR dengan Google Authenticator, Microsoft Authenticator, atau aplikasi
        sejenis, lalu masukkan kode 6 digit.
      </p>
      <div className="mb-5 flex flex-col items-center gap-3 rounded-[var(--radius-md)] bg-surface-2 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL generated server-side */}
        <img src={qr} alt="Kode QR untuk aplikasi autentikator" width={200} height={200} className="rounded bg-white p-1" />
        <div className="text-center">
          <p className="text-xs text-fg-subtle">Tidak bisa memindai? Masukkan kunci ini:</p>
          <p className="num mt-1 text-sm font-semibold break-all text-fg select-all">{grouped}</p>
        </div>
      </div>
      <MfaSetupForm next={first(sp.next)} />
    </>
  );
}
