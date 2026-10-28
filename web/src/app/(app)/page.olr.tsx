"use client";

import { useMemo, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BlufCard, EmptyState, InterimSentimentInfo, PageHeader, Reveal, StatusChip, type BlufTone, type ChipTone } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { hrefWith, isIssueKey, issueHref, issuesTakeaway, sentimentInterim, sentimentPending, type QueryState } from "@/components/issues/model";
import { periodIssueHref } from "@/components/issues/period";
import { OLR_ORG_ACTIONS } from "@/components/olr/org/actions";
import { AssignDrawerButton, type AssignProps } from "@/components/org/AssignDrawer";
import { OrgActionsContext } from "@/components/org/OrgActions";
import { ArahanList } from "@/components/overview/ArahanList";
import { HariIniPeriodView } from "@/components/overview/HariIniPeriodView";
import { arahanCopyText } from "@/components/overview/model";
import { CopyButton, DetailToggleAll } from "@/components/overview/OverviewControls";
import {
  AnalysisStepView,
  CriticalIssuesView,
  DetailPanel,
  EvidenceStepView,
  GeoSectionView,
  KeyFindings,
  MapStepView,
  MediaStepView,
  MeterStep,
  SentimentStepView,
  SummaryStep,
  TableStep,
  TOP_ISSUES,
  ViralTop,
  topByVm,
  type DetailContext,
} from "@/components/overview/views";
import { DailyBriefBar } from "@/components/reports/DailyBriefBar";
import type { GeoHeadline } from "@/lib/geo/mentions";
import { fmtNumber } from "@/lib/format";
import { olrFetch } from "@/lib/olr/client/core";
import { prefetchOlr, useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrOverviewDay, OlrOverviewIsu, OlrOverviewRange } from "@/lib/olr/types";
import { first } from "@/lib/page";
import type { IssueDetail } from "@/lib/queries/issues";
import { rangeQuery } from "@/lib/range";
import { LEVEL_CODE, LEVEL_LABEL, type Level } from "@/lib/viral";

// OLR build: Command Overview rendered in the browser from one GET /api/olr/overview call (?d= day or ?r= / ?from&to
// range), section for section as (app)/page.tsx: the same views (components/overview/views, HariIniPeriodView) fed
// from the payload instead of the server queries. The ?isu= drawer loads /api/olr/overview/isu when it opens.

/** The payload as the cache hands it over (Dates revived): the loaders' own types. */
interface Payload {
  day: OlrOverviewDay | null;
  range: OlrOverviewRange | null;
}

/** National level → BLUF status colour (orange = escalation, DESIGN.md §1). */
const LEVEL_TONE: Record<Level, { bluf: BlufTone; chip: ChipTone }> = {
  waspada: { bluf: "gold", chip: "gold" },
  siaga: { bluf: "orange", chip: "orange" },
  krisis: { bluf: "negative", chip: "negative-solid" },
};

/** Province drawer headlines are not in the payload (size budget): one small call when a province opens. */
const headlinesLoader = (query: string) => async (layer: string, prov: string) => {
  const q = new URLSearchParams(query);
  q.set("layer", layer);
  q.set("prov", prov);
  return (await olrFetch<GeoHeadline[]>("GET", `/api/olr/overview/headlines?${q}`)).data ?? [];
};

/** Hover/focus on an issue-table row (a link to /?…&isu=<key>) warms that drawer's call. */
function prefetchIsuDrawer(date: string) {
  return (e: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const href = (e.target as Element).closest?.("a[href]")?.getAttribute("href");
    if (!href) return;
    const u = new URL(href, "http://olr.local");
    const key = u.searchParams.get("isu") ?? undefined;
    if (u.pathname === "/" && isIssueKey(key)) prefetchOlr(olrApi.overviewIsu(date, key));
  };
}

function Day({ d, sp, detail }: { d: OlrOverviewDay; sp: QueryState; detail: IssueDetail | null }) {
  const { overview: ov, cfg, date, window: win } = d;
  const { edition, issues } = ov;
  const status = d.status;
  const highTier = d.highTier;
  const top = topByVm(issues, TOP_ISSUES);
  const issueHrefs = Object.fromEntries(issues.map((r) => [r.key, issueHref(r.key, date)]));
  const loadHeadlines = useMemo(() => headlinesLoader(`d=${encodeURIComponent(date)}`), [date]);
  const ctx: DetailContext = { date, sp, ov, cfg, win, volume: d.detail.volume };
  const prefetchIsu = useMemo(() => prefetchIsuDrawer(date), [date]);
  // AssignButton (server) = AssignDrawerButton + assignedUnits(editionDate) + can(user, "tugaskan_aksi").
  const assign = (p: AssignProps): ReactNode => (
    <AssignDrawerButton {...p} assignedUnit={d.assigned[p.editionDate]?.[`${p.source}:${p.sourceRef}`] ?? null} canAssign={d.canAssign} />
  );

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={d.dateline}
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

      <DailyBriefBar date={date} reports={d.reports} />

      <GeoSectionView data={d.map} win={win} initialLayer={first(sp.peta)} issueHrefs={issueHrefs} loadHeadlines={loadHeadlines} />

      <Reveal className="space-y-6 md:space-y-8">
        <ViralTop rows={top} cfg={cfg} />
        <KeyFindings notes={ov.notes} date={date} />
      </Reveal>

      <CriticalIssuesView
        rows={top}
        date={date}
        cfg={cfg}
        notes={d.critical.notes}
        drivers={top.map((r) => d.critical.drivers[r.key])}
        assign={assign}
      />

      <ArahanList
        items={ov.arahan}
        date={date}
        from={ov.arahanDate}
        actions={ov.arahan.length > 0 && <CopyButton text={arahanCopyText(ov.arahan)} />}
        aside={(a) =>
          ov.arahanDate &&
          assign({
            editionDate: ov.arahanDate,
            source: "arahan",
            sourceRef: String(a.id),
            what: a.action,
            informed: a.actors.join(", ") || null,
            whenText: a.timing,
            priority: a.priority,
            isu: a.issueLabel,
          })
        }
      />

      <section aria-labelledby="detail-h" className="space-y-3">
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
            <AnalysisStepView ctx={ctx} recs={d.detail.recommendations} />
          </div>
        </DetailPanel>
        <DetailPanel id="media" title="Media monitoring">
          <MediaStepView ctx={ctx} groups={d.detail.liveByIssue} />
        </DetailPanel>
        <DetailPanel id="peta" title="Peta isu · Viral Meter lengkap & meter detail">
          <div className="space-y-4">
            <MapStepView ctx={ctx} vm={d.detail.vmSeries} />
            <MeterStep ctx={ctx} />
          </div>
        </DetailPanel>
        <DetailPanel id="sentimen" title="Sentimen">
          <SentimentStepView ctx={ctx} counts={d.detail.sentiment} />
        </DetailPanel>
        <DetailPanel id="tabel" title="Tabel isu">
          <div onPointerOver={prefetchIsu} onFocus={prefetchIsu}>
            <TableStep ctx={ctx} />
          </div>
        </DetailPanel>
        <DetailPanel id="bukti" title="Bukti lapangan & pemetaan media">
          <EvidenceStepView ctx={ctx} articles={d.detail.keyArticles} />
        </DetailPanel>
      </section>

      {detail && <IssueDrawer detail={detail} date={date} closeHref={hrefWith("/", sp, { isu: null })} />}
    </div>
  );
}

function Range({ r, sp, params }: { r: OlrOverviewRange; sp: QueryState; params: URLSearchParams }) {
  const query = rangeQuery(params).replace(/^\?/, "");
  const loadHeadlines = useMemo(() => headlinesLoader(query), [query]);
  return (
    <HariIniPeriodView
      data={r}
      sp={sp}
      geo={
        <GeoSectionView
          data={r.map}
          win={r.page.window}
          initialLayer={first(sp.peta)}
          issueHrefs={Object.fromEntries(r.vm.issues.map((s) => [s.key, periodIssueHref(s.key, sp)]))}
          loadHeadlines={loadHeadlines}
        />
      }
    />
  );
}

export default function CommandOverviewPage() {
  const params = useSearchParams();
  const q = useOlr<Payload>(olrApi.overview(params));
  const cur = q.isStale ? undefined : q.data;
  // ?isu=<key> (day mode): the drawer's detail loads when it opens; production audits it on every render with it.
  const isuKey = params.get("isu") ?? undefined;
  const drawerDate = cur?.day && isIssueKey(isuKey) ? cur.day.date : null;
  const isu = useOlr<OlrOverviewIsu>(drawerDate ? olrApi.overviewIsu(drawerDate, isuKey!) : null);
  const detail = drawerDate && !isu.isStale ? ((isu.data?.detail ?? null) as IssueDetail | null) : null;
  useOlrAuditView(detail ? `/isu/${detail.issue.key}` : null, { d: drawerDate, via: "hari-ini" }, params.toString());

  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const sp: QueryState = Object.fromEntries(params);
  const { day, range } = q.data;
  return (
    <OrgActionsContext.Provider value={OLR_ORG_ACTIONS}>
      {range ? (
        <Range r={range} sp={sp} params={params} />
      ) : day ? (
        <Day d={day} sp={sp} detail={detail} />
      ) : (
        <>
          <PageHeader eyebrow="Apa yang harus saya tahu pagi ini?" title="Belum ada edisi brief." />
          <EmptyState description="Edisi pertama akan muncul di sini setelah data dimuat." />
        </>
      )}
    </OrgActionsContext.Provider>
  );
}
