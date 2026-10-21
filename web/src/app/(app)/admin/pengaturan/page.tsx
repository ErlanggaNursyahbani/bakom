import type { Metadata } from "next";
import { Card, Chip, EmptyState, PageHeader } from "@/components/ui";
import { FourEyesForm, SessionForm, ViralForm } from "@/components/admin/SettingsForms";
import { auditView } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { ABSOLUTE_TIMEOUT_MS, IDLE_TIMEOUT_MS } from "@/lib/auth/session";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { getSessionSetting, settingsHistory } from "@/lib/queries/admin";
import { getSettingRecord } from "@/lib/settings";

export const metadata: Metadata = { title: "Pengaturan" };

const KEY_LABEL: Record<string, string> = {
  viral_meter: "Ambang Viral Meter",
  four_eyes: "Prinsip empat mata",
  session: "Batas waktu sesi",
};

function Version({ version, at }: { version: number; at: Date | null }) {
  return (
    <span className="text-sm text-fg-subtle">
      Versi <span className="num">{fmtNumber(version)}</span>
      {at && <> · diubah {fmtRelative(at)}</>}
    </span>
  );
}

export default async function AdminPengaturanPage() {
  const admin = await requireAdmin();
  const [viral, fourEyes, session, history] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("four_eyes"),
    getSessionSetting(),
    settingsHistory(),
  ]);
  await auditView(admin.id, "/admin/pengaturan");

  const v = viral.value;
  // The running session code still uses its built-in constants until it reads this setting.
  const liveIdle = IDLE_TIMEOUT_MS / 60_000;
  const liveAbs = ABSOLUTE_TIMEOUT_MS / 3_600_000;
  const sessionApplied = session.value.idleMinutes === liveIdle && session.value.absoluteHours === liveAbs;

  return (
    <>
      <PageHeader
        eyebrow="Ambang Viral Meter dan aturan persetujuan"
        title={`Isu bertier Tinggi di atas VM ${fmtNumber(v.tierRedMin)}; persetujuan brief ${
          fourEyes.value.enabled ? "wajib oleh orang kedua" : "boleh oleh penyunting sendiri"
        }.`}
        description="Setiap perubahan disimpan sebagai versi baru dan tercatat di log audit. Nilai yang sudah tersimpan di edisi lama tidak dihitung ulang."
      />

      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Viral Meter" actions={<Version version={viral.version} at={viral.updatedAt} />}>
          <ViralForm value={v} version={viral.version} />
        </Card>

        <div className="space-y-8">
          <Card title="Persetujuan brief" actions={<Version version={fourEyes.version} at={fourEyes.updatedAt} />}>
            <FourEyesForm enabled={fourEyes.value.enabled} version={fourEyes.version} />
          </Card>

          <Card
            title="Sesi"
            actions={
              sessionApplied ? (
                <Chip tone="positive" dot>
                  Berlaku
                </Chip>
              ) : (
                <Chip tone="gold" dot title={`Yang berlaku: ${liveIdle} menit / ${liveAbs} jam`}>
                  Belum diterapkan
                </Chip>
              )
            }
          >
            {!sessionApplied && (
              <p className="mb-4 rounded-[var(--radius-sm)] bg-gold-soft px-3 py-2 text-sm text-gold-fg">
                Sistem masih memakai <span className="num">{liveIdle}</span> menit idle dan{" "}
                <span className="num">{liveAbs}</span> jam maksimal sampai pembaruan berikutnya diterapkan.
              </p>
            )}
            <SessionForm value={session.value} version={session.version} />
          </Card>
        </div>
      </div>

      <Card title="Riwayat perubahan" className="mt-8">
        {history.length ? (
          <ol className="divide-y divide-line">
            {history.map((h) => (
              <li key={`${h.key}-${h.version}`} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:justify-between">
                <span className="text-sm text-fg">
                  <span className="font-semibold">{KEY_LABEL[h.key] ?? h.key}</span>{" "}
                  <span className="num text-fg-muted">v{h.version}</span>
                  <span className="text-fg-muted"> · {h.updatedByEmail ?? "nilai awal"}</span>
                  <code className="num mt-0.5 block truncate text-xs text-fg-subtle" title={JSON.stringify(h.value)}>
                    {JSON.stringify(h.value)}
                  </code>
                </span>
                <span className="num shrink-0 text-sm text-fg-subtle">{fmtDateTime(h.updatedAt)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState />
        )}
      </Card>
    </>
  );
}
