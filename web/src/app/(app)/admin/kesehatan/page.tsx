import type { Metadata } from "next";
import Link from "next/link";
import { Card, Chip, EmptyState, KPI, KPIRow, PageHeader, Table, type ChipTone, type Column } from "@/components/ui";
import { auditView } from "@/lib/audit";
import { requireCapability } from "@/lib/auth";
import {
  editionFreshness,
  fmtDuration,
  healthHeadline,
  runState,
  sourceState,
  type RunState,
  type SourceState,
} from "@/lib/admin/health";
import { fmtDate, fmtDateLong, fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import {
  appInfo,
  dbHealth,
  lastChainCheck,
  latestEdition,
  latestRunsPerFlow,
  recentErrors,
  sourceStatuses,
  type FlowRow,
  type SourceRow,
} from "@/lib/queries/admin";

export const metadata: Metadata = { title: "Kesehatan Sistem" };

const RUN_CHIP: Record<RunState, { tone: ChipTone; label: string }> = {
  ok: { tone: "positive", label: "Berhasil" },
  failed: { tone: "negative", label: "Gagal" },
  running: { tone: "neutral", label: "Berjalan" },
  stuck: { tone: "gold", label: "Macet?" },
};

const SOURCE_CHIP: Record<SourceState, { tone: ChipTone; label: string }> = {
  ok: { tone: "positive", label: "Normal" },
  error: { tone: "negative", label: "Galat" },
  stale: { tone: "gold", label: "Basi > 24 jam" },
  never: { tone: "neutral", label: "Belum pernah" },
};

function Ago({ at, empty = "—" }: { at: Date | null; empty?: string }) {
  if (!at) return <span className="text-fg-subtle">{empty}</span>;
  return (
    <span className="whitespace-nowrap" title={fmtDateTime(at)}>
      {fmtRelative(at)}
    </span>
  );
}

export default async function AdminKesehatanPage() {
  const admin = await requireCapability("lihat_log_audit");
  const now = new Date();
  const db = await dbHealth();
  // The (app) layout already queried the DB, so it is reachable here; dbHealth only reports details.
  const [flows, sources, edition, errors, chain, app] = await Promise.all([
    latestRunsPerFlow(),
    sourceStatuses(),
    latestEdition(),
    recentErrors(),
    lastChainCheck(),
    appInfo(),
  ]);
  await auditView(admin.id, "/admin/kesehatan");

  const freshness = editionFreshness(edition?.date ?? null, edition?.asOf ?? null, now);
  const flowStates = flows.map((f) => ({ ...f, state: runState(f.status, f.startedAt, now) }));
  const failedFlows = flowStates.filter((f) => f.state === "failed" || f.state === "stuck").length;
  const sourceRows = sources.map((s) => ({ ...s, state: sourceState(s, now) }));
  const badSources = sourceRows.filter((s) => s.state === "error" || s.state === "stale").length;

  const flowColumns: Column<FlowRow & { state: RunState }>[] = [
    { key: "flow", header: "Alur", sortValue: (f) => f.flow, render: (f) => <span className="font-semibold">{f.flow}</span> },
    {
      key: "status",
      header: "Status terakhir",
      sortValue: (f) => f.state,
      render: (f) => (
        <Chip tone={RUN_CHIP[f.state].tone} dot>
          {RUN_CHIP[f.state].label}
        </Chip>
      ),
    },
    { key: "started", header: "Mulai", align: "right", sortValue: (f) => f.startedAt.getTime(), render: (f) => <Ago at={f.startedAt} /> },
    {
      key: "duration",
      header: "Durasi",
      align: "right",
      className: "hidden md:table-cell",
      render: (f) => (
        <span className="num">{fmtDuration((f.finishedAt ?? now).getTime() - f.startedAt.getTime())}</span>
      ),
    },
    {
      key: "rows",
      header: "Baris masuk → keluar",
      align: "right",
      className: "hidden lg:table-cell",
      render: (f) => (
        <span className="num">
          {fmtNumber(f.rowsIn)} → {fmtNumber(f.rowsOut)}
        </span>
      ),
    },
    {
      key: "fail24",
      header: "Gagal 24 jam",
      align: "right",
      sortValue: (f) => f.failures24h,
      render: (f) => <span className={f.failures24h ? "num font-bold text-negative-fg" : "num"}>{fmtNumber(f.failures24h)}</span>,
    },
    {
      key: "lastOk",
      header: "Terakhir berhasil",
      align: "right",
      className: "hidden md:table-cell",
      render: (f) => <Ago at={f.lastOkAt} empty="Belum pernah" />,
    },
  ];

  const sourceColumns: Column<SourceRow & { state: SourceState }>[] = [
    { key: "source", header: "Sumber", sortValue: (s) => s.source, render: (s) => <span className="font-semibold">{s.source}</span> },
    {
      key: "state",
      header: "Status",
      sortValue: (s) => s.state,
      render: (s) => (
        <Chip tone={SOURCE_CHIP[s.state].tone} dot>
          {SOURCE_CHIP[s.state].label}
        </Chip>
      ),
    },
    { key: "ok", header: "Terakhir OK", align: "right", sortValue: (s) => s.lastOkAt?.getTime() ?? null, render: (s) => <Ago at={s.lastOkAt} /> },
    {
      key: "err",
      header: "Galat terakhir",
      className: "hidden md:table-cell",
      render: (s) =>
        s.lastErrorAt ? (
          <span className="block max-w-80 truncate text-fg-muted" title={s.lastError ?? undefined}>
            <Ago at={s.lastErrorAt} /> · {s.lastError ?? "tanpa pesan"}
          </span>
        ) : (
          <span className="text-fg-subtle">—</span>
        ),
    },
    {
      key: "items",
      header: "Item 24 jam",
      align: "right",
      sortValue: (s) => s.items24h,
      render: (s) => <span className="num">{fmtNumber(s.items24h)}</span>,
    },
  ];

  const freshTone = freshness.state === "fresh" ? "positive" : "negative";
  const freshLabel =
    freshness.state === "fresh" ? "Segar" : freshness.state === "missing" ? "Belum ada" : "Basi";

  return (
    <>
      <PageHeader
        eyebrow="Apakah data hari ini lengkap dan segar?"
        title={healthHeadline({ freshness, failedFlows, badSources, chainOk: chain?.ok ?? true, dbOk: db.ok })}
        description={`Diperiksa ${fmtDateTime(now)}. Edisi diharapkan terbit setiap hari paling lambat 08.00 WIB.`}
      />

      {freshness.state !== "fresh" && (
        <div role="alert" className="mb-6 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm text-negative-fg">
          <p className="font-bold">Data basi: halaman produk masih menampilkan edisi {fmtDate(edition?.date ?? null, "d MMM yyyy", "—")}.</p>
          <p className="mt-0.5">
            Edisi yang diharapkan: {fmtDateLong(freshness.expected)}. Periksa alur pipeline yang gagal di bawah sebelum
            pengguna membaca brief pagi.
          </p>
        </div>
      )}

      <KPIRow className="mb-8">
        <KPI
          label="Edisi terbaru"
          value={edition ? fmtDate(edition.date, "d MMM") : null}
          adornment={<Chip tone={freshTone}>{freshLabel}</Chip>}
          hint={edition?.asOf ? `data s.d. ${fmtDateTime(edition.asOf)}` : undefined}
        />
        <KPI label="Alur pipeline gagal/macet" value={failedFlows} tone={failedFlows > 0 ? "alert" : "default"} hint={`dari ${fmtNumber(flows.length)} alur`} />
        <KPI label="Sumber bermasalah" value={badSources} tone={badSources > 0 ? "orange" : "default"} hint={`dari ${fmtNumber(sources.length)} sumber`} />
        <KPI
          label="Rantai log audit"
          // The number is the entries checked; the verdict is a word, so it goes in the chip (mono is for numbers).
          value={chain ? chain.checked : null}
          unit={chain ? "entri" : undefined}
          adornment={
            chain ? (
              chain.ok ? (
                <Chip tone="positive" dot>
                  Utuh
                </Chip>
              ) : (
                <Chip tone="negative-solid">Rusak di #{chain.brokenAt}</Chip>
              )
            ) : undefined
          }
          hint={
            chain ? (
              `diperiksa ${fmtRelative(chain.at)}`
            ) : (
              <Link href="/admin/log" className="underline underline-offset-4 hover:text-fg">
                Belum diperiksa · periksa di Log Audit
              </Link>
            )
          }
        />
      </KPIRow>

      <div className="space-y-8">
        <Card title="Pipeline" eyebrow="Run terakhir per alur">
          <Table
            caption="Run pipeline terakhir per alur"
            columns={flowColumns}
            rows={flowStates}
            rowKey={(f) => f.flow}
            sortParam="fsort"
            dense
            empty={<EmptyState description="Pipeline belum pernah mencatat run." />}
          />
        </Card>

        <Card title="Sumber data">
          <Table
            caption="Status sumber data"
            columns={sourceColumns}
            rows={sourceRows}
            rowKey={(s) => s.source}
            sortParam="ssort"
            dense
            empty={<EmptyState description="Belum ada sumber yang melapor status." />}
          />
        </Card>

        <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <Card title="Galat terbaru" eyebrow="7 hari terakhir">
            {errors.length ? (
              <ol className="divide-y divide-line">
                {errors.map((e, i) => (
                  <li key={`${e.kind}-${e.name}-${i}`} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-fg">
                        {e.name} <span className="font-normal text-fg-subtle">· {e.kind === "pipeline" ? "pipeline" : "sumber"}</span>
                      </span>
                      <Ago at={e.at} />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm break-words text-fg-muted">{e.message ?? "Tanpa pesan galat."}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="Tidak ada galat" description="Tidak ada run gagal atau galat sumber dalam 7 hari." />
            )}
          </Card>

          <Card title="Basis data & aplikasi" tone="sunken">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-fg-subtle">Koneksi DB</dt>
              <dd>
                {db.ok ? (
                  <Chip tone="positive" dot>
                    Terhubung · <span className="num">{fmtNumber(db.latencyMs)} ms</span>
                  </Chip>
                ) : (
                  <Chip tone="negative-solid">Gagal: {db.error}</Chip>
                )}
              </dd>
              <dt className="text-fg-subtle">PostgreSQL</dt>
              <dd className="num text-fg">{db.serverVersion ?? "—"}</dd>
              <dt className="text-fg-subtle">Migrasi</dt>
              <dd className="text-fg">
                <span className="num">{db.applied.at(-1) ?? "—"}</span>
                <span className="block text-xs text-fg-muted">
                  {fmtNumber(db.applied.length)} diterapkan
                  {db.pending.length ? (
                    <Chip tone="gold" className="ml-2">
                      {fmtNumber(db.pending.length)} tertunda
                    </Chip>
                  ) : null}
                </span>
              </dd>
              <dt className="text-fg-subtle">Versi aplikasi</dt>
              <dd className="num text-fg">
                {app.version ?? "—"}
                {app.commit && <span className="text-fg-muted"> · {app.commit}</span>}
              </dd>
              <dt className="text-fg-subtle">Runtime</dt>
              <dd className="num text-fg">Node {app.node}</dd>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
