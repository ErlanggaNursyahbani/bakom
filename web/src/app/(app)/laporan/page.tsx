import type { Metadata } from "next";
import { CircleAlert } from "lucide-react";
import { BriefInbox } from "@/components/reports/BriefInbox";
import { DailyReports } from "@/components/reports/DailyReports";
import { GeneratePreview, type PreviewJob } from "@/components/reports/GeneratePreview";
import { GenerateReports } from "@/components/reports/GenerateReports";
import { PeriodPanel } from "@/components/reports/PeriodPanel";
import { QuickReports } from "@/components/reports/QuickReports";
import { TopicReport } from "@/components/reports/TopicReport";
import { PageHeader, SectionPanel, Tabs } from "@/components/ui";
import { can, requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { listDailyReports } from "@/lib/queries/daily-reports";
import { listIssuesOn } from "@/lib/queries/quick-reports";
import { editionsIn, resolvePageRange } from "@/lib/queries/range";
import { getReportJob, listReportJobs } from "@/lib/queries/report-jobs";
import { countBriefs, listBriefs } from "@/lib/queries/reports";
import { canReviewDaily, canWithdrawDaily, groupByDate } from "@/lib/reports/daily";
import { canReviewJob, canSeeJob, canSubmitJob, specOf } from "@/lib/reports/generate";
import { isQuickId } from "@/lib/reports/quick";
import { TOPIC_MAX } from "@/lib/reports/topic";
import { STATUS_TABS, parseStatusTab } from "@/lib/reports/workflow";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Laporan" };

const GALAT = {
  edisi: "Edisi tidak ditemukan; draf tidak dibuat.",
  input: "Permintaan tidak valid; draf tidak dibuat.",
  isu: "Pilih isu untuk Flash Report.",
  kosong: "Edisi ini belum punya data untuk laporan itu; draf tidak dibuat. Pilih tanggal lain di bilah atas.",
  topik: "Tulis permintaan 3–200 karakter, mis. “sentimen karhutla 19 okt”.",
  periode: "Pilih periode (3, 7, 30 hari atau rentang) di bilah atas; laporan periode tidak dibuat.",
  belum: "Template laporan itu belum tersedia.",
  "periode-kosong": "Tidak ada edisi dalam periode itu; laporan periode tidak dibuat.",
} as const;

function takeaway(counts: Record<"draft" | "in_review" | "published", number>): string {
  if (counts.in_review > 0) return "Ada brief yang menunggu persetujuan — tinjau sebelum diterbitkan.";
  if (counts.draft > 0) return "Tidak ada yang menunggu persetujuan; draf siap dilengkapi dan diajukan.";
  if (counts.published > 0) return "Semua brief sudah terbit.";
  return "Belum ada brief. Mulai dari Generate cepat atau Report Topik Custom.";
}

export default async function LaporanPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = parseStatusTab(first(sp.tab));
  const reviewer = can(user, "setujui_terbitkan_laporan");
  const laporan = Number(first(sp.laporan));
  const [counts, rows, page, fourEyes, daily, jobs, picked] = await Promise.all([
    countBriefs(user),
    listBriefs(tab, user),
    resolvePageRange(sp),
    getSetting("four_eyes"),
    listDailyReports(user),
    listReportJobs(user, reviewer),
    Number.isInteger(laporan) && laporan > 0 ? getReportJob(laporan) : Promise.resolve(null),
  ]);
  const job = picked && canSeeJob(user, picked) ? picked : null;
  const preview: PreviewJob | null = job && {
    id: job.id,
    kind: job.kind,
    title: `${specOf(job.kind).label} · ${fmtDate(job.editionDate)}`,
    editionDate: job.editionDate,
    params: job.params,
    createdAt: new Date(job.createdAt).toISOString(),
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    error: job.error,
    filename: job.filename,
    sizeBytes: job.sizeBytes,
    summary: job.summary,
    sample: job.sample,
    narrativeSource: job.narrativeSource,
    publication: job.publication,
    canSubmit: canSubmitJob(user, job),
    canReview: canReviewJob(user, job),
  };
  // Generate cepat and Report Topik use the selected day, or the range's last day.
  const edition = page?.span.to ?? null;
  const drafter = can(user, "buat_draf_laporan");
  const [editions, issues] = await Promise.all([
    page?.state.mode === "range" ? editionsIn(page.span) : Promise.resolve([]),
    drafter && edition ? listIssuesOn(edition) : Promise.resolve([]),
  ]);
  const galat = first(sp.galat);
  const cepat = first(sp.cepat);
  const topik = (first(sp.topik) ?? "").trim().slice(0, TOPIC_MAX);

  return (
    <>
      <PageHeader
        eyebrow="Laporan · Brief mana yang perlu disusun, disetujui, diterbitkan?"
        title={takeaway(counts)}
        description={
          fourEyes.enabled
            ? "Prinsip empat mata aktif: brief disetujui oleh orang yang tidak ikut menulis atau mengajukannya."
            : "Draf diajukan, disetujui, lalu terbit terkunci dan bisa diunduh sebagai PDF bertanda air atau HTML."
        }
      />

      {galat && Object.hasOwn(GALAT, galat) && (
        <p role="alert" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm font-semibold text-negative-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" /> {GALAT[galat as keyof typeof GALAT]}
        </p>
      )}

      <section id="generate" aria-label="Generate laporan" className="mb-8 grid scroll-mt-28 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <GenerateReports date={edition} issues={issues} jobs={jobs} selected={job?.id ?? null} userId={user.id} drafter={drafter} />
        <SectionPanel title="Pratinjau" description="Laporan tampil di sini setelah selesai disusun.">
          <GeneratePreview job={preview} />
        </SectionPanel>
      </section>

      <DailyReports
        days={groupByDate(daily)}
        date={edition}
        reviewer={canReviewDaily(user)}
        withdrawer={canWithdrawDaily(user)}
        viewer={!can(user, "buat_draf_laporan")}
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          {!drafter && (
            <SectionPanel title="Akses baca">
              <p className="text-sm text-fg-muted">
                Peran Anda membaca laporan dan mengunduh yang sudah terbit. Draf disusun Operator, Analyst atau Admin.
              </p>
            </SectionPanel>
          )}
          {drafter && edition && <QuickReports date={edition} issues={issues} active={isQuickId(cepat) ? cepat : null} />}
          {drafter && edition && <TopicReport date={edition} initial={topik} clarify={first(sp.klarifikasi) === "1" && topik.length > 0} issues={issues} />}
          {drafter && page && <PeriodPanel page={page} editions={editions} sp={sp} />}
        </div>

        <section aria-label={STATUS_TABS.find((t) => t.value === tab)?.label} className="min-w-0">
          <Tabs label="Status brief" tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.value] }))} className="mb-4" />
          <BriefInbox rows={rows} status={tab} userId={user.id} fourEyes={fourEyes.enabled} drafter={drafter} />
        </section>
      </div>
    </>
  );
}
