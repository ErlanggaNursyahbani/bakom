import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, Chip, PageHeader } from "@/components/ui";
import { ChangePasswordForm, LogoutAllButton, RestartMfaForm, RevokeSessionButton } from "@/components/admin/ProfileForms";
import { getSession, requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/admin/rules";
import { describeUserAgent, sessionRef } from "@/lib/admin/sessions";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { myAccount, mySessions } from "@/lib/queries/admin";

export const metadata: Metadata = { title: "Profil & keamanan" };

export default async function ProfilPage() {
  const user = await requireUser({ allowTemporaryPassword: true });
  const session = await getSession();
  if (!session) redirect("/login");
  const [account, sessions] = await Promise.all([myAccount(user.id), mySessions(user.id)]);
  const others = sessions.length - 1;

  const title = account.temporaryPassword
    ? "Ganti kata sandi sementara Anda sebelum memakai COMINT."
    : others > 0
      ? `Akun Anda terlindungi MFA dan sedang masuk di ${fmtNumber(sessions.length)} perangkat.`
      : "Akun Anda terlindungi MFA; hanya perangkat ini yang sedang masuk.";

  return (
    <>
      <PageHeader
        eyebrow="Akun, kata sandi, dan MFA"
        title={title}
        chips={<Chip tone={user.role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[user.role]}</Chip>}
        description={`${user.name ? `${user.name} · ` : ""}${user.email}`}
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
        <Card
          title="Kata sandi"
          tone={account.temporaryPassword ? "cream" : "default"}
          actions={
            <span className="text-sm text-fg-subtle" title={fmtDateTime(account.passwordChangedAt)}>
              diganti {fmtRelative(account.passwordChangedAt)}
            </span>
          }
        >
          <ChangePasswordForm />
        </Card>

        <div className="space-y-8">
          <Card
            title="Verifikasi dua langkah (MFA)"
            actions={
              <Chip tone="positive" dot>
                Aktif
              </Chip>
            }
          >
            <p className="mb-4 text-sm text-fg-muted">
              Ganti ponsel atau aplikasi autentikator? Buktikan dengan kata sandi dan kode saat ini, lalu pindai kode QR
              baru. Sesi di perangkat lain akan diakhiri.
            </p>
            <RestartMfaForm />
          </Card>

          <Card title="Info akun" tone="sunken">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-fg-subtle">Email</dt>
              <dd className="break-all text-fg">{user.email}</dd>
              <dt className="text-fg-subtle">Dibuat</dt>
              <dd className="num text-fg">{fmtDateTime(account.createdAt)}</dd>
              <dt className="text-fg-subtle">Login terakhir</dt>
              <dd className="num text-fg">{fmtDateTime(account.lastLoginAt)}</dd>
            </dl>
          </Card>
        </div>
      </div>

      <Card title="Sesi aktif" className="mt-8" actions={<LogoutAllButton />}>
        <ul className="divide-y divide-line">
          {sessions.map((s) => {
            const current = s.tokenHash === session.tokenHash;
            const device = describeUserAgent(s.userAgent);
            return (
              <li key={sessionRef(s.tokenHash)} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-fg">
                    {device}
                    {current && <Chip tone="brand">Perangkat ini</Chip>}
                  </p>
                  <p className="text-sm text-fg-muted">
                    {s.ip ? <span className="num">{s.ip}</span> : "IP tidak diketahui"} · masuk {fmtDateTime(s.createdAt)} · aktif {fmtRelative(s.lastSeenAt)}
                  </p>
                </div>
                {!current && <RevokeSessionButton sessionRef={sessionRef(s.tokenHash)} label={device} />}
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
