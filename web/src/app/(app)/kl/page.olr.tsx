"use client";

import { notFound, useSearchParams } from "next/navigation";
import {
  AlignmentChip,
  BlufCard,
  ButtonLink,
  Chip,
  Drawer,
  EmptyState,
  FallbackNote,
  KPI,
  KPIRow,
  PageHeader,
  Reveal,
  StatusChip,
  StepTabs,
} from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { apiPath, spRecord, toWindow } from "@/components/olr/kl/client";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { InstitutionDetailBody } from "@/components/people/InstitutionDetailBody";
import { InstitutionsPanel } from "@/components/people/InstitutionsPanel";
import { GovernorsPanel, GroupSentimentPanel } from "@/components/people/KlGroupPanels";
import { MentionsPanel } from "@/components/people/MentionsPanel";
import { MisalignedPanel } from "@/components/people/MisalignedPanel";
import { OfficialsPanel } from "@/components/people/OfficialsPanel";
import { RegisterPanel, StatementFlags } from "@/components/people/RegisterPanel";
import { StatementDetail } from "@/components/people/StatementDetail";
import {
  countAlignments,
  countAlignmentsBy,
  emptyCounts,
  groupSentiment,
  institutionTypeLabel,
  institutionVmSummary,
  misalignedFirst,
  parseRegisterFilters,
  peopleTakeaway,
  scopeLabel,
  speakerOf,
  type StatementRow,
} from "@/components/people/model";
import { withParams, type SearchRecord } from "@/components/people/url";
import { fmtDate, fmtNumber } from "@/lib/format";
import { useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrKl, OlrKlDetail, OlrKlPage } from "@/lib/olr/types";
import type { InstitutionDetail } from "@/lib/queries/people";
import type { PageRange } from "@/lib/queries/range";
import { fmtCoverage, fmtSpan, rangeLabel } from "@/lib/range";

// OLR build: K/L Watch rendered in the browser from one GET /api/olr/kl call (all three tabs). Same sections as
// (app)/kl/page.tsx; the drawers (?item= / ?ki=) load through GET /api/olr/kl/detail. An open drawer is audited for
// every URL shown (as the server page does on each render), also when its payload comes from the cache.

const QUESTION = "Siapa bicara apa, dan apakah sejalan?";
const EMPTY_TITLE = "Belum ada pernyataan pejabat yang terpetakan";
const TABS = ["instansi", "pejabat", "register"] as const;
type Tab = (typeof TABS)[number];

function Kl({ p, sp, params, fresh }: { p: OlrKlPage; sp: SearchRecord; params: URLSearchParams; fresh: boolean }) {
  const page = p.range as unknown as PageRange;
  const span = page.state.mode === "range" ? page.span : null;
  const { date, keep, stDate, sentDate } = p;
  const win = toWindow(p.window);
  const statements = p.statements as StatementRow[];
  const mentionsPanel = <MentionsPanel rows={p.mentions} scanned={p.scanned} win={win} date={date} span={span ?? undefined} keep={keep} />;

  const tabParam = params.get("tab") ?? undefined;
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "instansi";
  const itemOf = (s: { id: number; no: number }) => (span ? `i${s.id}` : String(s.no));
  const item = tab === "register" ? (params.get("item") ?? undefined) : undefined;
  const listed = item ? statements.find((s) => itemOf(s) === item) : undefined;
  const kiAbbr = tab === "instansi" ? (params.get("ki") ?? undefined) : undefined;
  // The drawer's full row / institution detail.
  const detail = useOlr<OlrKlDetail>(item || kiAbbr ? apiPath("/api/olr/kl/detail", params, { item, ki: kiAbbr }) : null);
  // kl/page.tsx: auditView("/kl", { ...keep, statement | institution }) whenever a drawer resolves.
  const auditKey = params.toString();
  const foundInst = kiAbbr && !detail.isStale ? detail.data?.institution : null;
  useOlrAuditView(fresh && listed ? "/kl" : null, { ...keep, statement: listed?.no ?? null }, auditKey);
  useOlrAuditView(fresh && foundInst ? "/kl" : null, { ...keep, institution: foundInst?.abbr ?? null }, auditKey);

  if (span && statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} meta={`${rangeLabel(page.state)} · ${fmtCoverage(page.coverage)}`} />
        {mentionsPanel}
        <EmptyState
          className="mt-6"
          description={`Register kurasi belum memuat pernyataan bertanggal ${fmtSpan(span.from, span.to)}.`}
          action={
            stDate ? (
              <ButtonLink href={`/kl?d=${stDate}`} variant="secondary" size="sm">
                Buka register edisi {fmtDate(stDate)}
              </ButtonLink>
            ) : undefined
          }
        />
      </>
    );
  }
  if (statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} meta={p.dayMeta} />
        {mentionsPanel}
        <div className="mt-6">
          <EditionEmpty what="Peta pernyataan pejabat" date={date} latest={p.latestStatement} path="/kl" />
        </div>
      </>
    );
  }
  if (item && !listed) notFound();

  const cfg = p.cfg!;
  const { officials, institutions } = p;
  const counts = countAlignments(statements);
  const vm = institutionVmSummary(
    institutions.filter((i) => i.type !== "negara_lain"),
    cfg.tierRedMin,
  );
  const speakingInstitutions = new Set(statements.map((s) => s.institutionAbbr).filter(Boolean)).size;
  const reg = (patch: Record<string, string>) => `${withParams("/kl", { ...keep, tab: "register" }, patch)}#tampilan`;
  const statement = listed && (detail.data?.statement?.id === listed.id ? detail.data.statement : listed);
  const instRow = kiAbbr ? institutions.find((i) => i.abbr === kiAbbr) : undefined;
  const inst = kiAbbr ? (detail.data?.institution as InstitutionDetail | null | undefined) : undefined;
  const instShown = inst?.abbr === kiAbbr ? inst : undefined;
  const kpiHint = "buka di register";

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`${QUESTION} · ${rangeLabel(page.state)}`}
        title={peopleTakeaway(statements)}
        meta={span ? `${p.curatedLine} · ${fmtCoverage(page.coverage)}` : p.curatedLine}
        status={
          vm.measured > 0
            ? {
                label: `Instansi VM > ${fmtNumber(cfg.tierRedMin)}`,
                value: fmtNumber(vm.high),
                tone: vm.high > 0 ? "negative" : "default",
                chip: <StatusChip tone="neutral">dari {fmtNumber(vm.measured)} terukur</StatusChip>,
              }
            : undefined
        }
      >
        <p>
          <span className="num text-fg">{fmtNumber(statements.length)}</span> pernyataan dari{" "}
          <span className="num text-fg">{fmtNumber(speakingInstitutions)}</span> instansi terpetakan di register.
          {vm.top && (
            <>
              {" "}
              Viral Meter K/L tertinggi: <strong className="font-bold text-fg">{vm.top.abbr}</strong> (
              <span className="num text-fg">{fmtNumber(vm.top.vm, { digits: 1 })}</span>) pada isu {scopeLabel(vm.top.topic)}.
            </>
          )}
        </p>
      </BlufCard>

      {!span && <FallbackNote from={stDate} date={date} />}

      <Reveal>
        <KPIRow>
          <KPI
            label="Perlu diselaraskan"
            value={counts.perlu_diselaraskan}
            href={reg({ al: "perlu_diselaraskan" })}
            tone={counts.perlu_diselaraskan > 0 ? "gold" : "default"}
            hint={kpiHint}
          />
          <KPI label="Menekan" value={counts.menekan} href={reg({ al: "menekan" })} tone={counts.menekan > 0 ? "alert" : "default"} hint={kpiHint} />
          <KPI
            label="Pernyataan baru"
            value={statements.filter((s) => s.isNew).length}
            href={reg({ baru: "1" })}
            tone="blue"
            hint={span ? "ditandai baru di register" : "sejak edisi sebelumnya"}
          />
          <KPI
            label="Pemicu respons negatif"
            value={statements.filter((s) => s.isTrigger).length}
            href={reg({ pemicu: "1" })}
            tone="orange"
            hint={kpiHint}
          />
        </KPIRow>
      </Reveal>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <MisalignedPanel
          rows={misalignedFirst(statements)}
          itemHref={(s) => withParams("/kl", { ...keep, tab: "register" }, { item: itemOf(s) })}
          registerHref={{ menekan: reg({ al: "menekan" }), perlu: reg({ al: "perlu_diselaraskan" }) }}
        />
        {mentionsPanel}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GroupSentimentPanel rows={groupSentiment(officials)} from={sentDate ? fmtDate(sentDate, "d MMM") : null} />
        <GovernorsPanel rows={p.governors} win={win} keep={keep} />
      </div>

      <section aria-label="Tampilan K/L" className="space-y-4">
        <StepTabs
          id="tampilan"
          label="Tampilan K/L"
          defaultValue="instansi"
          className="scroll-mt-28"
          tabs={[
            { value: "instansi", label: "Instansi" },
            { value: "pejabat", label: "Pejabat" },
            { value: "register", label: "Register pernyataan" },
          ]}
        />

        {(tab === "pejabat" || tab === "instansi") &&
          (span ? <CuratedNote from={sentDate} span={span} /> : sentDate !== stDate && <FallbackNote from={sentDate} date={date} />)}
        {tab === "pejabat" && <OfficialsPanel rows={officials} sp={sp} keep={keep} />}
        {tab === "instansi" && <InstitutionsPanel rows={institutions} sp={sp} cfg={cfg} />}
        {tab === "register" && <RegisterPanel statements={statements} filters={parseRegisterFilters(sp)} sp={sp} keep={keep} itemOf={itemOf} />}
      </section>

      {statement && (
        <Drawer
          closeHref={withParams("/kl", sp, { item: null })}
          eyebrow={`Pernyataan no. ${statement.no} · ${fmtDate(statement.date)}`}
          title={speakerOf(statement)}
          headerExtra={
            <>
              <AlignmentChip alignment={statement.alignment} />
              <StatementFlags s={statement} />
            </>
          }
        >
          <StatementDetail s={statement} keep={keep} />
        </Drawer>
      )}
      {kiAbbr && (instShown || instRow) && (
        <Drawer
          closeHref={withParams("/kl", sp, { ki: null })}
          eyebrow={`Instansi · ${institutionTypeLabel((instShown ?? instRow)!.type)}`}
          title={(instShown ?? instRow)!.name}
          headerExtra={<Chip>{kiAbbr}</Chip>}
        >
          {instShown ? (
            <InstitutionDetailBody
              inst={instShown}
              counts={countAlignmentsBy(statements, (s) => s.institutionAbbr).get(instShown.abbr) ?? emptyCounts()}
              keep={keep}
            />
          ) : (
            <p className="text-sm text-fg-subtle">Memuat…</p>
          )}
        </Drawer>
      )}
    </div>
  );
}

export default function KlPage() {
  const params = useSearchParams();
  const q = useOlr<OlrKl>(olrApi.kl(params));
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const page = q.data.page as OlrKlPage | null;
  return (
    <div>
      {page ? (
        <Kl p={page} sp={spRecord(params)} params={params} fresh={!q.isStale} />
      ) : (
        <>
          <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} />
          <EditionEmpty what="Peta pernyataan pejabat" date={null} latest={null} path="/kl" />
        </>
      )}
    </div>
  );
}
