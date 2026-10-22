import {
  BlufCard,
  EmptyState,
  InterimSentimentInfo,
  KPI,
  KPIRow,
  PageHeader,
  Reveal,
  StatusChip,
  StepTabs,
  type BlufTone,
  type ChipTone,
} from "@/components/ui";
import { ArahanList } from "@/components/overview/ArahanList";
import { HariIniPeriod } from "@/components/overview/HariIniPeriod";
import { StepPanel } from "@/components/overview/StepPanels";
import { countDelta } from "@/components/overview/model";
import { STEPS, parseStep } from "@/components/overview/steps";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import {
  hrefWith,
  highestLevel,
  isIssueKey,
  issuesMovesTakeaway,
  issuesTakeaway,
  joinId,
  needsAttention,
  sentimentInterim,
  sentimentPending,
  topIssue,
} from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { getRunning } from "@/lib/edition";
import { fmtDate, fmtNumber, fmtSigned, fmtTime } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getIssueDetail } from "@/lib/queries/issues";
import { getLiveWindow, getOutletVolume } from "@/lib/queries/live";
import { getOverview } from "@/lib/queries/overview";
import { resolvePageRange } from "@/lib/queries/range";
import { editionDayLong } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import { LEVEL_CODE, LEVEL_LABEL, type Level } from "@/lib/viral";

const HL: Record<string, string> = { red: "hl-negative", gold: "hl-gold" };
/** National level → BLUF status colour (orange = escalation, DESIGN.md §1). */
const LEVEL_TONE: Record<Level, { bluf: BlufTone; chip: ChipTone }> = {
  waspada: { bluf: "gold", chip: "gold" },
  siaga: { bluf: "orange", chip: "orange" },
  krisis: { bluf: "negative", chip: "negative-solid" },
};
const PENDING = "Menunggu label sentimen (Jev)";

// Owner: overview-issues. Module 1 Command Overview.
export default async function CommandOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <HariIniPeriod page={page} sp={sp} />;
  // Day mode (the default): the same edition resolveEditionDate() gave.
  const date = page?.state.mode === "day" ? page.state.date : null;
  const [ov, cfg, running, win] = await Promise.all([
    date ? getOverview(date) : null,
    getViralConfig(),
    getRunning(),
    date ? getLiveWindow(date) : null,
  ]);
  if (!date || !ov || !win) {
    return (
      <>
        <PageHeader eyebrow="Apa yang harus saya tahu pagi ini?" title="Belum ada edisi brief." />
        <EmptyState description="Edisi pertama akan muncul di sini setelah data dimuat." />
      </>
    );
  }

  const { edition, issues } = ov;
  const attention = needsAttention(issues);
  const top = topIssue(issues);
  const prevCount = countDelta(attention.length, ov.prevAttentionCount);
  const score = ov.scoreNarasi;
  // Printed status wins; otherwise the most severe stored issue level (derived, never invented).
  const status = edition.statusLevel ?? highestLevel(issues);
  // Pipeline editions can have VM but no level yet (no real % kontra): the Siaga count is unknown, not 0.
  const levelsKnown = issues.some((r) => r.level);
  const pending = sentimentPending(issues);
  const interim = sentimentInterim(issues);
  const highTier = issues.filter((r) => r.tier === "red").length;
  const leadOthers = attention.filter((r) => r.key !== top?.key).map((r) => r.label);
  const step = parseStep(sp.step);

  const [volume, detail] = await Promise.all([
    getOutletVolume(win, 8),
    isIssueKey(first(sp.isu)) ? getIssueDetail(date, first(sp.isu)!) : null,
  ]);
  if (detail) await auditView(user.id, `/isu/${detail.issue.key}`, { d: date, via: "hari-ini" });

  const isRunning = running?.date === date;
  const dateline = isRunning ? editionDayLong(date, running) : `${editionDayLong(date, running)} · data s.d. ${fmtTime(edition.asOf)}`;
  const lead = top && (
    <>
      <span className={top.tier ? HL[top.tier] : undefined}>{top.name}</span> memimpin Viral Meter
      {leadOthers.length > 0 ? <>; berstatus Siaga atau lebih tinggi: {joinId(leadOthers)}.</> : "."}
    </>
  );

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
                {status ? `${LEVEL_CODE[status]} · ${fmtNumber(highTier)} isu VM tinggi` : pending ? "Menunggu label" : "Belum ada level"}
              </StatusChip>
              {status && interim && !edition.statusLevel && <InterimSentimentInfo align="end" />}
            </span>
          ),
        }}
        meta={`${fmtNumber(issues.length)} isu dipantau${status ? (edition.statusLevel ? " · level tertinggi edisi" : " · level tertinggi di antara isu") : ""}`}
      >
        {edition.coverSentence ? (
          <p>
            {edition.coverSentence} {edition.statusNote}
          </p>
        ) : edition.headline ? (
          lead && <p>{lead}</p>
        ) : (
          // The derived title already names the leader: the body says what moved and what needs attention.
          <p>
            {issuesMovesTakeaway(issues)}
            {attention.length > 0 && ` Berstatus Siaga atau lebih tinggi: ${joinId(attention.map((r) => r.label))}.`}
          </p>
        )}
      </BlufCard>

      <Reveal className="space-y-6 md:space-y-8">
        <KPIRow>
          <KPI
            label="Isu Siaga/Krisis"
            value={levelsKnown ? attention.length : null}
            unit={levelsKnown ? "isu" : undefined}
            tone={attention.length > 0 ? "alert" : "default"}
            delta={levelsKnown ? (prevCount ?? undefined) : undefined}
            good="down"
            hint={pending ? PENDING : `dari ${fmtNumber(issues.length)} isu`}
            href={hrefWith("/isu", {}, { d: date, level: attention.some((r) => r.level === "krisis") ? "krisis" : "siaga" })}
          />
          <KPI
            label="Isu bertier Tinggi"
            value={issues.length ? highTier : null}
            unit={issues.length ? "isu" : undefined}
            tone={highTier > 0 ? "orange" : "default"}
            hint={top ? `VM di atas ${fmtNumber(cfg.tierRedMin)} · dipimpin ${top.label}` : undefined}
            href={hrefWith("/isu", {}, { d: date, tier: "red" })}
          />
          <KPI
            label="Score Narasi"
            value={score.value === null ? null : fmtSigned(score.value, { digits: Number.isInteger(score.value) ? 0 : 1 })}
            delta={score.delta ?? undefined}
            good="up"
            tone="accent"
            hint={
              score.value === null
                ? "berita daring"
                : score.stale
                  ? `berita daring · data per ${fmtDate(score.day)}`
                  : "berita daring, % positif − % negatif"
            }
          />
          <KPI
            label={isRunning ? "Berita 24 jam" : "Berita edisi"}
            value={volume.total}
            unit="berita"
            tone="blue"
            hint={`${fmtNumber(volume.tagged)} terkait isu · pipeline`}
            href={hrefWith("/", sp, { step: "media", isu: null })}
          />
        </KPIRow>

        <StepTabs label="Alur Daily Brief Lite" param="step" tabs={[...STEPS]} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0">
            <StepPanel step={step} ctx={{ date, sp, ov, cfg, win, volume }} />
          </div>
          <ArahanList items={ov.arahan} date={date} from={ov.arahanDate} />
        </div>
      </Reveal>

      {detail && <IssueDrawer detail={detail} date={date} closeHref={hrefWith("/", sp, { isu: null })} />}
    </div>
  );
}
