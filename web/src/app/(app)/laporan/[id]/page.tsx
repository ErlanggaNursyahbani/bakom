import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CircleAlert, Download, FileCode2, Hourglass, Lock, Printer } from "lucide-react";
import { BriefEditor } from "@/components/reports/BriefEditor";
import { DiffView } from "@/components/reports/DiffView";
import { EditorFlushProvider } from "@/components/reports/EditorContext";
import { Markdown } from "@/components/reports/Markdown";
import { ApprovalChain, VersionHistory } from "@/components/reports/Rail";
import { WorkflowActions } from "@/components/reports/WorkflowActions";
import { BriefStatusChip, Button, ButtonLink, Card, Drawer, PageHeader, buttonClass } from "@/components/ui";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { canDownloadBrief } from "@/lib/auth/capabilities";
import { fmtDate, fmtDateTime, fmtRelative } from "@/lib/format";
import { first, type Params, type SearchParams } from "@/lib/page";
import { getBrief, getVersionSections, listApprovals, listVersions, shownVersion } from "@/lib/queries/reports";
import { diffSections } from "@/lib/reports/diff";
import { readPeriod } from "@/lib/reports/period";
import { fmtCoverage } from "@/lib/range";
import { reportLabel } from "@/lib/reports/quick";
import { can, canView } from "@/lib/reports/workflow";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Brief" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LaporanIdPage({ params, searchParams }: { params: Params<"id">; searchParams: SearchParams }) {
  const user = await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const [brief, versions, approvals, fourEyes] = await Promise.all([getBrief(id), listVersions(id), listApprovals(id), getSetting("four_eyes")]);
  if (!brief || !canView(brief, user)) notFound();
  await auditView(user.id, `/laporan/${id}`, { status: brief.status, version: brief.currentVersion });

  const period = readPeriod(brief.provenance);
  const version = shownVersion(brief);
  const sections = await getVersionSections(id, version);

  const compare = Number(first(sp.bandingkan));
  const comparing = Number.isInteger(compare) && compare > 1 && versions.some((v) => v.version === compare);
  const diffs = comparing ? diffSections(await getVersionSections(id, compare - 1), await getVersionSections(id, compare)) : null;
  const href = (q: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "bandingkan" && k !== "pdf") p.set(k, v);
    for (const [k, v] of Object.entries(q)) p.set(k, v);
    const qs = p.toString();
    return `/laporan/${id}${qs ? `?${qs}` : ""}`;
  };

  const state = { status: brief.status, contributorIds: brief.contributorIds, fourEyes: fourEyes.enabled };
  const editable = can("edit", state, user).ok;
  const checks = { approve: can("approve", state, user), submit: can("submit", state, user), review: can("request_changes", state, user) };
  const downloadable = canDownloadBrief(user, brief.status);

  return (
    <EditorFlushProvider>
      <PageHeader
        eyebrow={`${reportLabel(brief.kind, brief.provenance)} · ${period ? fmtCoverage(period.coverage) : `Edisi ${fmtDate(brief.editionDate)}`}`}
        chips={<BriefStatusChip status={brief.status} />}
        title={brief.title}
        meta={`Versi ${brief.currentVersion} · diubah ${fmtRelative(brief.updatedAt)}${brief.lastEditorName ? ` oleh ${brief.lastEditorName}` : ""}`}
        actions={
          <>
            <ButtonLink href={`/laporan/${id}/print`} variant="secondary" icon={<Printer aria-hidden className="size-4" />} target="_blank">
              Pratinjau cetak
            </ButtonLink>
            {/* A plain link: the PDF route may redirect to MFA re-verification first. */}
            {downloadable ? (
              <>
                <a href={`/api/laporan/${id}/pdf`} className={buttonClass("secondary", "md")}>
                  <Download aria-hidden className="size-4" />
                  Unduh PDF
                </a>
                <a href={`/api/laporan/${id}/html`} className={buttonClass("ghost", "md")}>
                  <FileCode2 aria-hidden className="size-4" />
                  Unduh HTML
                </a>
              </>
            ) : (
              <Button variant="secondary" icon={<Download aria-hidden className="size-4" />} disabled title="Viewer hanya mengunduh laporan yang sudah terbit">
                Unduh PDF (setelah terbit)
              </Button>
            )}
          </>
        }
      />

      {first(sp.pdf) === "gagal" && (
        <p role="alert" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm font-semibold text-negative-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          PDF gagal dibuat. Coba lagi; jika berulang, laporkan ke admin (lihat Sistem › Kesehatan).
        </p>
      )}
      {first(sp.pdf) === "sibuk" && (
        <p role="status" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-gold-soft px-4 py-3 text-sm font-semibold text-gold-fg">
          <Hourglass aria-hidden className="size-4 shrink-0" />
          Banyak PDF sedang dibuat. Coba unduh lagi dalam satu menit.
        </p>
      )}
      {brief.status === "published" && (
        <p className="mb-6 flex items-start gap-2 rounded-[var(--radius-md)] bg-surface-2 px-4 py-3 text-sm text-fg">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
          <span>
            <strong>Terbit dan terkunci.</strong> Disetujui {brief.approvedByName ? `oleh ${brief.approvedByName} ` : ""}
            pada {fmtDateTime(brief.publishedAt)}. Isi tidak bisa diubah lagi.
          </span>
        </p>
      )}
      {brief.status === "in_review" && (
        <p className="mb-6 flex items-start gap-2 rounded-[var(--radius-md)] bg-gold-soft px-4 py-3 text-sm text-gold-fg">
          <Hourglass aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Menunggu persetujuan.</strong> Diajukan {brief.submittedByName ? `oleh ${brief.submittedByName} ` : ""}
            {fmtRelative(brief.submittedAt)}. Isi dikunci selama peninjauan.
          </span>
        </p>
      )}

      {/* < 1024 the rail (status, approval chain, versions) comes first; Ajukan sits in the editor's sticky bar. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <aside
          aria-label="Status dan riwayat brief"
          className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--topbar-h)+24px)] lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-var(--topbar-h)-48px)] lg:self-start lg:overflow-y-auto"
        >
          <Card title="Status" headingLevel={2}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-fg-subtle">Klasifikasi</dt>
              <dd className="text-fg">{brief.classification ?? "TERBATAS"}</dd>
              <dt className="text-fg-subtle">Data per</dt>
              <dd className="text-fg">{fmtDateTime(brief.asOf ?? brief.editionAsOf)}</dd>
              <dt className="text-fg-subtle">Dibuat oleh</dt>
              <dd className="text-fg">{brief.createdByName ?? "—"}</dd>
            </dl>
            {brief.status === "in_review" && (
              <div className="mt-4">
                <WorkflowActions briefId={id} status={brief.status} {...checks} />
              </div>
            )}
          </Card>
          <Card title="Rantai persetujuan" headingLevel={2}>
            <ApprovalChain rows={approvals} awaiting={brief.status === "in_review"} />
          </Card>
          <Card title="Riwayat versi" headingLevel={2}>
            <VersionHistory rows={versions} compareHref={(v) => href({ bandingkan: String(v) })} selected={comparing ? compare : undefined} />
          </Card>
        </aside>

        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {editable ? (
            <BriefEditor
              briefId={id}
              version={brief.currentVersion}
              initialSections={sections}
              actions={<WorkflowActions briefId={id} status={brief.status} {...checks} />}
            />
          ) : (
            <div className="flex flex-col gap-4">
              {sections.map((s, i) => (
                <article key={s.key} className="rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1 md:p-6">
                  <header className="mb-3 flex items-start gap-3">
                    <span className="num mt-0.5 text-xs font-bold text-fg-subtle" aria-hidden>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h2 className="text-md font-bold text-balance text-fg">{s.heading}</h2>
                  </header>
                  <Markdown source={s.body_md} />
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {diffs && (
        <Drawer eyebrow="Riwayat versi" title={`Perubahan versi ${compare - 1} → ${compare}`} closeHref={href({})} size="lg">
          <DiffView diffs={diffs} />
        </Drawer>
      )}
    </EditorFlushProvider>
  );
}
