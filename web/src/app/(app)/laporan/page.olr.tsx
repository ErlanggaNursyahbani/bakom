"use client";

import { useSearchParams } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { LAPORAN_API, OLR_REPORT_ACTIONS, useHrefAction } from "@/components/olr/laporan/actions";
import { BriefInbox } from "@/components/reports/BriefInbox";
import { DailyReports } from "@/components/reports/DailyReports";
import { GeneratePreview } from "@/components/reports/GeneratePreview";
import { GenerateReports } from "@/components/reports/GenerateReports";
import { PeriodPanel } from "@/components/reports/PeriodPanel";
import { QuickReports } from "@/components/reports/QuickReports";
import { ReportActionsContext } from "@/components/reports/ReportActions";
import { TopicReport } from "@/components/reports/TopicReport";
import { EmptyState, PageHeader, SectionPanel, Tabs } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrLaporan } from "@/lib/olr/types";
import type { BriefRow } from "@/lib/queries/reports";
import type { ReportJob } from "@/lib/queries/report-jobs";
import type { PageRange } from "@/lib/queries/range";
import type { DailyDay } from "@/lib/reports/daily";
import { isQuickId } from "@/lib/reports/quick";
import { TOPIC_MAX } from "@/lib/reports/topic";
import { STATUS_TABS } from "@/lib/reports/workflow";
import { rangeQuery } from "@/lib/range";

// OLR build: /laporan rendered in the browser from one GET /api/olr/laporan call. Same sections as
// (app)/laporan/page.tsx (GALAT and takeaway copied from it); mutations go through /api/olr/actions/laporan-*.
// Dates arrive as ISO strings; the shared components format them with lib/format, which takes both.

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

/** The API query: the range params plus the two that change the data (?tab=, ?laporan=); the rest is client-only. */
function apiPath(sp: URLSearchParams): string {
  const p = new URLSearchParams(rangeQuery(sp));
  for (const k of ["tab", "laporan"]) {
    const v = sp.get(k);
    if (v) p.set(k, v);
  }
  const qs = p.toString();
  return `${LAPORAN_API}${qs ? `?${qs}` : ""}`;
}

function Laporan({ data, sp }: { data: OlrLaporan; sp: URLSearchParams }) {
  const generate = useHrefAction("/api/olr/actions/laporan-generate");
  const quick = useHrefAction("/api/olr/actions/laporan-draft", "quick");
  const topic = useHrefAction("/api/olr/actions/laporan-draft", "topic");
  const period = useHrefAction("/api/olr/actions/laporan-draft", "period");
  const { counts, drafter, edition, issues, tab } = data;
  const page = data.page as unknown as PageRange | null;
  const galat = sp.get("galat") ?? undefined;
  const cepat = sp.get("cepat");
  const topik = (sp.get("topik") ?? "").trim().slice(0, TOPIC_MAX);

  return (
    <>
      <PageHeader
        eyebrow="Laporan · Brief mana yang perlu disusun, disetujui, diterbitkan?"
        title={takeaway(counts)}
        description={
          data.fourEyes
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
        <GenerateReports
          date={edition}
          issues={issues}
          jobs={data.jobs as unknown as ReportJob[]}
          selected={data.selected}
          userId={data.userId}
          drafter={drafter}
          action={generate}
        />
        <SectionPanel title="Pratinjau" description="Laporan tampil di sini setelah selesai disusun.">
          <GeneratePreview job={data.preview} />
        </SectionPanel>
      </section>

      <DailyReports days={data.daily as unknown as DailyDay[]} date={edition} {...data.dailyRoles} />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          {!drafter && (
            <SectionPanel title="Akses baca">
              <p className="text-sm text-fg-muted">
                Peran Anda membaca laporan dan mengunduh yang sudah terbit. Draf disusun Operator, Analyst atau Admin.
              </p>
            </SectionPanel>
          )}
          {drafter && edition && <QuickReports date={edition} issues={issues} active={isQuickId(cepat) ? cepat : null} action={quick} />}
          {drafter && edition && (
            <TopicReport
              // Remount on a new request so the input shows it (the server page renders it fresh on each redirect).
              key={topik}
              date={edition}
              initial={topik}
              clarify={sp.get("klarifikasi") === "1" && topik.length > 0}
              issues={issues}
              action={topic}
            />
          )}
          {drafter && page && <PeriodPanel page={page} editions={data.editions} sp={Object.fromEntries(sp)} action={period} />}
        </div>

        <section aria-label={STATUS_TABS.find((t) => t.value === tab)?.label} className="min-w-0">
          <Tabs label="Status brief" tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.value] }))} className="mb-4" />
          <BriefInbox rows={data.rows as unknown as BriefRow[]} status={tab} userId={data.userId} fourEyes={data.fourEyes} drafter={drafter} />
        </section>
      </div>
    </>
  );
}

export default function LaporanPage() {
  const sp = useSearchParams();
  const q = useOlr<OlrLaporan>(apiPath(sp));
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  return (
    <ReportActionsContext value={OLR_REPORT_ACTIONS}>
      <div className={q.loading ? "opacity-60 transition-opacity" : undefined}>
        <Laporan data={q.data} sp={new URLSearchParams(sp)} />
      </div>
    </ReportActionsContext>
  );
}
