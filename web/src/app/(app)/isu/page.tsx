import Link from "next/link";
import {
  BlufCard,
  EmptyState,
  FallbackNote,
  InterimSentimentNote,
  KPI,
  KPIRow,
  LevelChip,
  PageHeader,
  PendingSentiment,
  SectionPanel,
  SourcePending,
  Sparkline,
  StatusChip,
  StepTabs,
  Table,
  VmMeter,
  type Column,
} from "@/components/ui";
import { ActorClassification, TopicRiskStep } from "@/components/issues/ActorPanels";
import { actorsSentence, classifyActors, countStances, isStance, stanceByCluster } from "@/components/issues/actors";
import { FilterBar } from "@/components/issues/FilterBar";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { IsuPeriod } from "@/components/issues/IsuPeriod";
import { Delta, IssueName, IssueStackList, Pct } from "@/components/issues/parts";
import {
  LEVEL_SEVERITY,
  filterIssues,
  isIssueKey,
  hrefWith,
  issuesMovesTakeaway,
  parseIssueFilters,
  sentimentInterim,
  sentimentPending,
  type IssueRow,
} from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber, fmtPercent } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getIssueDetail, listIssueSnapshots, listVmHistory } from "@/lib/queries/issues";
import { listStatements } from "@/lib/queries/people";
import { resolvePageRange } from "@/lib/queries/range";
import { editionDayLong } from "@/lib/running";
import { getRunning } from "@/lib/edition";
import { getViralConfig } from "@/lib/settings";

const QUESTION = "Isu mana yang paling viral dan kenapa berubah?";
/** Editions in the VM sparkline of each row. */
const TREND_EDITIONS = 7;

const STEPS = [
  { value: "isu", label: "Daftar isu" },
  { value: "aktor", label: "Klasifikasi aktor" },
  { value: "topik", label: "Topik × risiko" },
] as const;
type Step = (typeof STEPS)[number]["value"];

function parseStep(v: string | undefined): Step {
  return STEPS.find((s) => s.value === v)?.value ?? "isu";
}

/** Columns dropped when no issue of the edition has a value (e.g. pipeline editions before sentiment labels). */
const OPTIONAL: Record<string, (r: IssueRow) => unknown> = {
  kontra: (r) => r.kontraPct,
  online: (r) => r.onlineShare,
  social: (r) => r.socialShare,
  level: (r) => r.level,
  trigger: (r) => r.trigger,
};

// Owner: overview-issues
export default async function IsuPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <IsuPeriod page={page} sp={sp} question={QUESTION} />;
  const date = page?.state.mode === "day" ? page.state.date : null;
  if (!date) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Belum ada edisi." />
        <EmptyState description="Daftar isu akan muncul setelah edisi pertama dimuat." />
      </>
    );
  }

  const [rows, history, cfg, statementDate, running] = await Promise.all([
    listIssueSnapshots(date),
    listVmHistory(date, TREND_EDITIONS),
    getViralConfig(),
    latestEditionWith("statements", date),
    getRunning(),
  ]);
  const filters = parseIssueFilters(sp);
  const shown = filterIssues(rows, filters);
  const step = parseStep(first(sp.step));

  // Actor classification from the statement register (latest edition ≤ date that has one).
  const statements = statementDate ? await listStatements(statementDate) : [];
  const actors = classifyActors(statements);
  const stances = countStances(actors);
  const [sikap, cluster] = [first(sp.sikap), first(sp.topik)];
  const actorFilters = {
    stance: isStance(sikap) ? sikap : null,
    cluster: cluster && actors.some((a) => a.clusters.includes(cluster)) ? cluster : null,
  };
  const highRisk = rows.filter((r) => r.tier === "red").length;
  const registerMeta = statementDate ? `Register pernyataan ${fmtDate(statementDate)}` : null;
  const share = (n: number) => `${fmtPercent((n / actors.length) * 100, { digits: 0 })} dari aktor terpetakan`;
  const stepHref = (patch: Record<string, string | null>) => hrefWith("/isu", sp, { item: null, ...patch });

  const selected = first(sp.item);
  const detail = isIssueKey(selected) ? await getIssueDetail(date, selected) : null;
  if (detail) await auditView(user.id, `/isu/${detail.issue.key}`, { d: date, via: "drawer" });

  const drawerHref = (r: IssueRow) => hrefWith("/isu", sp, { item: r.key });
  const allColumns: Column<IssueRow>[] = [
    { key: "isu", header: "Isu", render: (r) => <IssueName row={r} />, sortValue: (r) => r.label },
    {
      key: "vm",
      header: "Viral Meter",
      className: "min-w-52",
      render: (r) => <VmMeter vm={r.vm} cfg={cfg} />,
      sortValue: (r) => r.vm,
    },
    {
      key: "tren",
      header: "Tren",
      className: "hidden lg:table-cell",
      render: (r) => {
        const vms = history.get(r.key) ?? [];
        const known = vms.filter((v): v is number => v !== null);
        return (
          <Sparkline
            values={vms}
            domain={[0, 100]}
            width={80}
            height={24}
            className="text-fg-muted"
            label={
              known.length >= 2
                ? `VM ${fmtNumber(known.length)} edisi terakhir: ${fmtNumber(known[0], { digits: 0 })} ke ${fmtNumber(known[known.length - 1], { digits: 0 })}`
                : "Tren belum tersedia"
            }
          />
        );
      },
    },
    { key: "delta", header: "Δ", align: "right", render: (r) => <Delta value={r.delta} />, sortValue: (r) => r.delta },
    { key: "kontra", header: "Kontra", align: "right", render: (r) => <Pct value={r.kontraPct} />, sortValue: (r) => r.kontraPct },
    { key: "online", header: "Daring", align: "right", className: "hidden lg:table-cell", render: (r) => <Pct value={r.onlineShare} />, sortValue: (r) => r.onlineShare },
    { key: "social", header: "Medsos", align: "right", className: "hidden lg:table-cell", render: (r) => <Pct value={r.socialShare} />, sortValue: (r) => r.socialShare },
    { key: "level", header: "Level", render: (r) => (r.level ? <LevelChip level={r.level} /> : <span className="text-fg-subtle">—</span>), sortValue: (r) => (r.level ? LEVEL_SEVERITY[r.level] : null) },
    {
      key: "trigger",
      header: "Pemicu",
      className: "hidden xl:table-cell max-w-[22rem]",
      render: (r) => <span className="line-clamp-2 text-sm text-fg-muted">{r.trigger ?? "—"}</span>,
    },
  ];
  const columns = allColumns.filter((c) => !OPTIONAL[c.key] || rows.some((r) => OPTIONAL[c.key](r) !== null));

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`${QUESTION.replace("?", "")} · ${editionDayLong(date, running)}`}
        title={issuesMovesTakeaway(rows)}
        status={{
          label: "Isu risiko tinggi",
          value: fmtNumber(highRisk),
          tone: highRisk > 0 ? "negative" : "default",
          chip: <StatusChip tone="neutral">dari {fmtNumber(rows.length)} isu</StatusChip>,
        }}
        meta={registerMeta ?? undefined}
      >
        Diurutkan menurut Viral Meter; pilih isu untuk alasan perubahan, arahan, dan bukti.
        {actors.length > 0 && ` ${actorsSentence(stances)}`}
      </BlufCard>

      {actors.length > 0 && (
        <KPIRow>
          <KPI label="Aktor terpetakan" value={actors.length} hint={`${fmtNumber(statements.length)} pernyataan di register`} href={stepHref({ step: "aktor", sikap: null })} />
          <KPI label="KONTRA pemerintah" value={stances.kontra} tone="alert" hint={share(stances.kontra)} href={stepHref({ step: "aktor", sikap: "kontra" })} />
          <KPI label="Netral / campuran" value={stances.netral} tone="gold" hint={share(stances.netral)} href={stepHref({ step: "aktor", sikap: "netral" })} />
          <KPI label="PRO pemerintah" value={stances.pro} tone="positive" hint={share(stances.pro)} href={stepHref({ step: "aktor", sikap: "pro" })} />
        </KPIRow>
      )}

      <StepTabs label="Alur discovery" param="step" tabs={STEPS.map((t) => ({ ...t }))} />

      {step === "isu" &&
        (rows.length === 0 ? (
          <EmptyState description="Edisi ini belum memuat data isu." />
        ) : (
          <div className="space-y-5">
            <FilterBar rows={rows} filters={filters} query={sp} />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-fg-muted" aria-live="polite">
                Menampilkan <span className="num font-semibold text-fg">{fmtNumber(shown.length)}</span> dari{" "}
                <span className="num">{fmtNumber(rows.length)}</span> isu
              </p>
              {sentimentPending(rows) && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
                  <PendingSentiment />
                  Kontra dan level muncul setelah label sentimen (Jev) masuk.
                </p>
              )}
              {sentimentInterim(rows) && <InterimSentimentNote />}
            </div>
            {shown.length === 0 ? (
              <EmptyState
                title="Tidak ada isu yang cocok"
                description="Ubah atau hapus filter untuk melihat isu lain."
                action={
                  <Link href={hrefWith("/isu", sp, { level: null, tier: null, kind: null })} className="font-semibold text-fg underline">
                    Hapus filter
                  </Link>
                }
              />
            ) : (
              <>
                <IssueStackList rows={shown} hrefFor={drawerHref} label="Daftar isu" className="md:hidden" />
                <Table
                  className="hidden md:block"
                  caption="Daftar isu menurut Viral Meter"
                  columns={columns}
                  rows={shown}
                  rowKey={(r) => r.key}
                  rowHref={drawerHref}
                  sort={first(sp.sort)}
                />
              </>
            )}
          </div>
        ))}

      {step === "aktor" && (
        <>
          <SectionPanel
            title="Klasifikasi aktor · PRO vs KONTRA pemerintah"
            description="Dari register pernyataan pejabat: sejalan = pro, menekan = kontra, perlu diselaraskan dan netral = netral/campuran. Sikap aktor = kelompok pernyataan terbanyak; seri dihitung netral/campuran."
          >
            <FallbackNote from={statementDate} date={date} className="mb-4" />
            {actors.length > 0 ? (
              <ActorClassification actors={actors} filters={actorFilters} sp={sp} sort={first(sp.urut) ?? null} />
            ) : (
              <EmptyState description="Belum ada register pernyataan untuk edisi ini atau sebelumnya, jadi aktor belum bisa diklasifikasikan." />
            )}
          </SectionPanel>
          <SourcePending what="Social Network Analysis · jaringan antar aktor" note="Relasi amplifikasi dan reply antar akun belum dikumpulkan; peta jaringan tampil setelah sumbernya masuk." />
        </>
      )}

      {step === "topik" && <TopicRiskStep rows={rows} clusters={stanceByCluster(statements)} registerMeta={registerMeta} />}

      {detail && <IssueDrawer detail={detail} date={date} closeHref={hrefWith("/isu", sp, { item: null })} />}
    </div>
  );
}
