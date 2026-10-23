import { Suspense } from "react";
import {
  BlufCard,
  EmptyState,
  InterimSentimentInfo,
  PageHeader,
  Reveal,
  Skeleton,
  StatusChip,
  type BlufTone,
  type ChipTone,
} from "@/components/ui";
import { AssignButton } from "@/components/org/AssignButton";
import { ArahanList } from "@/components/overview/ArahanList";
import { DailyBriefBar } from "@/components/reports/DailyBriefBar";
import {
  AnalysisStep,
  EvidenceStep,
  MapStep,
  MediaStep,
  MeterStep,
  SentimentStep,
  SummaryStep,
  TableStep,
  type DetailContext,
} from "@/components/overview/DetailPanels";
import { HariIniPeriod } from "@/components/overview/HariIniPeriod";
import { arahanCopyText } from "@/components/overview/model";
import { CopyButton, DetailToggleAll } from "@/components/overview/OverviewControls";
import { CriticalIssues, DetailPanel, GeoSection, KeyFindings, TOP_ISSUES, ViralTop, topByVm } from "@/components/overview/Sections";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { highestLevel, hrefWith, isIssueKey, issueHref, issuesTakeaway, sentimentInterim, sentimentPending } from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { getRunning } from "@/lib/edition";
import { fmtNumber, fmtTime } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getIssueDetail } from "@/lib/queries/issues";
import { getLiveWindow, getOutletVolume } from "@/lib/queries/live";
import { publishedOn } from "@/lib/queries/daily-reports";
import { getOverview, type Overview } from "@/lib/queries/overview";
import { resolvePageRange } from "@/lib/queries/range";
import { editionDayLong } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import { LEVEL_CODE, LEVEL_LABEL, type Level } from "@/lib/viral";

/** National level → BLUF status colour (orange = escalation, DESIGN.md §1). */
const LEVEL_TONE: Record<Level, { bluf: BlufTone; chip: ChipTone }> = {
  waspada: { bluf: "gold", chip: "gold" },
  siaga: { bluf: "orange", chip: "orange" },
  krisis: { bluf: "negative", chip: "negative-solid" },
};
const OUTLETS = 8;

/** No Δ from the previous edition's VM when it was made by the other method (a printed vm_prev still counts). */
const comparableIssues = (ov: Overview) =>
  ov.prevComparable ? ov.issues : ov.issues.map((r) => (r.vmPrev !== null ? r : { ...r, vmBefore: null, delta: null }));

function SectionSkeleton({ h = "h-72" }: { h?: string }) {
  return <Skeleton className={`${h} w-full rounded-[var(--radius-lg)]`} />;
}

// Owner: overview-issues. Module 1 Command Overview, v4.3 reading order:
// BLUF → peta provinsi → Viral Meter teratas → temuan → isu kritis → arahan → Detail (dapat dibuka).
export default async function CommandOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <HariIniPeriod page={page} sp={sp} />;
  // Day mode (the default): the same edition resolveEditionDate() gave.
  const date = page?.state.mode === "day" ? page.state.date : null;
  const [raw, cfg, running, win, reports] = await Promise.all([
    date ? getOverview(date) : null,
    getViralConfig(),
    getRunning(),
    date ? getLiveWindow(date) : null,
    date ? publishedOn(date) : {},
  ]);
  if (!date || !raw || !win) {
    return (
      <>
        <PageHeader eyebrow="Apa yang harus saya tahu pagi ini?" title="Belum ada edisi brief." />
        <EmptyState description="Edisi pertama akan muncul di sini setelah data dimuat." />
      </>
    );
  }

  const ov = { ...raw, issues: comparableIssues(raw) };
  const { edition, issues } = ov;
  // Printed status wins; otherwise the most severe stored issue level (derived, never invented).
  const status = edition.statusLevel ?? highestLevel(issues);
  const highTier = issues.filter((r) => r.tier === "red").length;
  const top = topByVm(issues, TOP_ISSUES);

  const [volume, detail] = await Promise.all([
    getOutletVolume(win, OUTLETS),
    isIssueKey(first(sp.isu)) ? getIssueDetail(date, first(sp.isu)!) : null,
  ]);
  if (detail) await auditView(user.id, `/isu/${detail.issue.key}`, { d: date, via: "hari-ini" });

  const isRunning = running?.date === date;
  const dateline = isRunning ? editionDayLong(date, running) : `${editionDayLong(date, running)} · data s.d. ${fmtTime(edition.asOf)}`;
  const ctx: DetailContext = { date, sp, ov, cfg, win, volume };
  const issueHrefs = Object.fromEntries(issues.map((r) => [r.key, issueHref(r.key, date)]));

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={dateline}
        title={edition.headline ?? issuesTakeaway(issues)}
        status={{
          label: "Status nasional",
          value: status ? LEVEL_LABEL[status] : "—",
          tone: status ? LEVEL_TONE[status].bluf : "default",
          chip: (
            <span className="flex items-center gap-1">
              <StatusChip tone={status ? LEVEL_TONE[status].chip : "neutral"}>
                {status
                  ? `${LEVEL_CODE[status]} · ${fmtNumber(highTier)} isu VM tinggi`
                  : sentimentPending(issues)
                    ? "Menunggu label"
                    : "Belum ada level"}
              </StatusChip>
              {status && sentimentInterim(issues) && !edition.statusLevel && <InterimSentimentInfo align="end" />}
            </span>
          ),
        }}
      />

      <DailyBriefBar date={date} reports={reports} />

      <Suspense fallback={<SectionSkeleton h="h-[32rem]" />}>
        <GeoSection win={win} hot={top} initialLayer={first(sp.peta)} issueHrefs={issueHrefs} />
      </Suspense>

      <Reveal className="space-y-6 md:space-y-8">
        <ViralTop rows={top} cfg={cfg} />
        <KeyFindings notes={ov.notes} date={date} />
      </Reveal>

      <Suspense fallback={<SectionSkeleton h="h-[28rem]" />}>
        <CriticalIssues rows={top} date={date} win={win} cfg={cfg} />
      </Suspense>

      <ArahanList
        items={ov.arahan}
        date={date}
        from={ov.arahanDate}
        actions={ov.arahan.length > 0 && <CopyButton text={arahanCopyText(ov.arahan)} />}
        aside={(a) =>
          ov.arahanDate && (
            <AssignButton
              editionDate={ov.arahanDate}
              source="arahan"
              sourceRef={String(a.id)}
              what={a.action}
              informed={a.actors.join(", ") || null}
              whenText={a.timing}
              priority={a.priority}
              isu={a.issueLabel}
            />
          )
        }
      />

      <section aria-labelledby="detail-h" className="space-y-3">
        <Suspense fallback={<SectionSkeleton h="h-80" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="detail-h" className="eyebrow">
                Detail
              </h2>
              <p className="text-sm text-fg-subtle">buka bila perlu · semua tetap mengikuti filter tanggal</p>
            </div>
            <DetailToggleAll />
          </div>
          <DetailPanel id="ringkasan" title="Ringkasan eksekutif lengkap">
            <div className="space-y-4">
              <SummaryStep ctx={ctx} />
              <AnalysisStep ctx={ctx} />
            </div>
          </DetailPanel>
          <DetailPanel id="media" title="Media monitoring">
            <MediaStep ctx={ctx} />
          </DetailPanel>
          <DetailPanel id="peta" title="Peta isu · Viral Meter lengkap & meter detail">
            <div className="space-y-4">
              <MapStep ctx={ctx} />
              <MeterStep ctx={ctx} />
            </div>
          </DetailPanel>
          <DetailPanel id="sentimen" title="Sentimen">
            <SentimentStep ctx={ctx} />
          </DetailPanel>
          <DetailPanel id="tabel" title="Tabel isu">
            <TableStep ctx={ctx} />
          </DetailPanel>
          <DetailPanel id="bukti" title="Bukti lapangan & pemetaan media">
            <EvidenceStep ctx={ctx} />
          </DetailPanel>
        </Suspense>
      </section>

      {detail && <IssueDrawer detail={detail} date={date} closeHref={hrefWith("/", sp, { isu: null })} />}
    </div>
  );
}
