import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { FourEyesForm, SessionForm, ViralForm } from "@/components/admin/SettingsForms";
import { auditView } from "@/lib/audit";
import { notFound } from "next/navigation";
import { can, requireUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { getSessionSetting, settingsHistory } from "@/lib/queries/admin";
import { getSettingRecord } from "@/lib/settings";
import { formulaText, momentumText, viralIndexText } from "@/components/panduan/model";

export const metadata: Metadata = { title: "Pengaturan" };

const KEY_LABEL: Record<string, string> = {
  viral_meter: "Ambang Viral Meter",
  four_eyes: "Prinsip empat mata",
  viral_calibration: "Kalibrasi Viral Meter",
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
  const admin = await requireUser();
  if (!canOpenSystemArea(admin)) notFound();
  // Admin reads the settings; only Super Admin changes them (the actions check ubah_pengaturan too).
  const readOnly = !can(admin, "ubah_pengaturan");
  const [viral, calibration, fourEyes, session, history] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("viral_calibration"),
    getSettingRecord("four_eyes"),
    getSessionSetting(),
    settingsHistory(),
  ]);
  await auditView(admin.id, "/admin/pengaturan");

  const v = viral.value;
  const c = calibration.value;

  return (
    <>
      <PageHeader
        eyebrow="Ambang Viral Meter dan aturan persetujuan"
        title={`Isu bertier Tinggi di atas VM ${fmtNumber(v.tierRedMin)}; persetujuan brief ${
          fourEyes.value.enabled ? "wajib oleh orang kedua" : "boleh oleh penyunting sendiri"
        }.`}
        description="Setiap perubahan disimpan sebagai versi baru dan tercatat di log audit. Nilai yang sudah tersimpan di edisi lama tidak dihitung ulang."
      />

      {readOnly && (
        <p role="note" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-surface-2 px-4 py-3 text-sm text-fg">
          <Lock aria-hidden className="size-4 shrink-0 text-fg-muted" />
          Hanya Super Admin yang dapat mengubah pengaturan ini. Anda melihatnya dalam mode baca.
        </p>
      )}

      <fieldset disabled={readOnly} className="contents">
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Viral Meter" actions={<Version version={viral.version} at={viral.updatedAt} />}>
          <ViralForm value={v} version={viral.version} />
        </Card>

        <div className="space-y-8">
          <Card title="Persetujuan brief" actions={<Version version={fourEyes.version} at={fourEyes.updatedAt} />}>
            <FourEyesForm enabled={fourEyes.value.enabled} version={fourEyes.version} />
          </Card>

          <Card title="Sesi" description="Berlaku langsung, juga untuk sesi yang sedang terbuka.">
            <SessionForm value={session.value} version={session.version} />
          </Card>

          <Card
            title="Kalibrasi Viral Meter"
            description="Metode rujukan klien (Daily Brief Lite); diubah lewat migrasi, lalu semua edisi pipeline diskor ulang."
            actions={<Version version={calibration.version} at={calibration.updatedAt} />}
          >
            <p className="num text-sm text-fg">{formulaText(c)}</p>
            <p className="mt-2 text-sm text-fg-muted">
              {viralIndexText()}. {momentumText()}; di bawah {fmtNumber(c.momentumMinVolume)} unggahan dipakai jumlah artikel.
            </p>
            <p className="mt-2 text-sm text-fg-muted">
              Pemicu terjadwal:{" "}
              {c.triggers.length
                ? c.triggers.map((t) => `${t.issue} ${t.from}${t.to && t.to !== t.from ? `–${t.to}` : ""}${t.label ? ` (${t.label})` : ""}`).join("; ")
                : "belum ada"}
              .
            </p>
          </Card>
        </div>
      </div>
      </fieldset>

      <Card title="Riwayat perubahan" className="mt-8">
        {history.length ? (
          <ol className="divide-y divide-line">
            {history.map((h) => (
              <li key={`${h.key}-${h.version}`} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:justify-between">
                <span className="min-w-0 flex-1 text-sm text-fg">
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
