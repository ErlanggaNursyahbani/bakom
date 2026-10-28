"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Avatar, BlufCard, EmptyState, InterimSentimentInfo, Reveal, SectionPanel, SourcePending, StatusChip, Table, type Column } from "@/components/ui";
import { countAlignments, notAligned } from "@/components/people/model";
import { MentionTrend, type TrendRow, type TrendSeries } from "@/components/presiden/MentionTrend";
import { compareHeadline, compareRows, parseView, PERSONS, MIN_LABELLED, personHeadline, type CompareCell, type CompareRow, type View, type Who } from "@/components/presiden/model";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import type { OlrPresiden, OlrPresidenPage } from "@/lib/olr/types";
import type { PersonWatch, PresidenWatch } from "@/lib/queries/presiden";
import { fmtSpan, rangeQuery } from "@/lib/range";
import { IssuesPanel, NewsPanel, PersonKpis, StatementsPanel } from "@/components/olr/presiden/PersonPanels";
import { PersonSwitch } from "@/components/olr/presiden/PersonSwitch";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";

// OLR build: President Watch rendered in the browser from one GET /api/olr/presiden?d= call. Same sections as
// (app)/presiden/page.tsx (helpers copied from it); the person view (?p=) switches without a data call.

const SERIES: Record<Who, TrendSeries> = {
  presiden: { key: "presiden", label: "Presiden", color: "var(--chart-1)" },
  wapres: { key: "wapres", label: "Wapres", color: "var(--chart-2)" },
};

const PENDING =
  "Survei persepsi publik, video pendek (TikTok/IG), komentar paling disukai, geo panel jejak isu, agenda & momentum";

function sentimentSentence(p: PersonWatch): string {
  const s = p.sentiment;
  if (!s) return `Belum ada berita berlabel sentimen yang menyebut ${p.role}.`;
  const src = s.source === "kurasi" ? `kurasi edisi ${fmtDate(s.edition, "d MMM")}` : s.source === "jev" ? "label Jev" : "label sementara";
  return `Net sentimen berita ${p.role} ${fmtSigned(s.value, { digits: 0 })} (${src}).`;
}

function statementSentence(p: PersonWatch): string {
  const n = p.statements.length;
  if (n === 0) return `Belum ada pernyataan ${p.role} di register untuk rentang ini.`;
  const off = notAligned(countAlignments(p.statements));
  return `${fmtNumber(n)} pernyataan ${p.role} terdokumentasi${off ? `, ${fmtNumber(off)} belum sejalan dengan pesan pusat` : ""}.`;
}

function trendRows(d: PresidenWatch): TrendRow[] {
  const { presiden: p, wapres: w } = d.persons;
  return d.trendDays.map((day, i) => ({
    day,
    presiden: p.trend[i].mentions,
    presidenNet: p.trend[i].net,
    wapres: w.trend[i].mentions,
    wapresNet: w.trend[i].net,
  }));
}

function trendSummary(people: PersonWatch[]): string {
  return people
    .map((p) => {
      const peak = p.trend.reduce((a, b) => (b.mentions > a.mentions ? b : a), p.trend[0]);
      const total = p.trend.reduce((s, t) => s + t.mentions, 0);
      return `${p.role}: ${fmtNumber(total)} berita, puncak ${fmtNumber(peak?.mentions ?? 0)} pada ${fmtDate(peak?.day, "d MMM")}.`;
    })
    .join(" ");
}

function TrendPanel({ data, people }: { data: PresidenWatch; people: PersonWatch[] }) {
  const days = data.trendDays;
  return (
    <SectionPanel
      title="Tren sebutan & sentimen berita"
      description={`${fmtNumber(days.length)} hari · ${fmtSpan(days[0], days[days.length - 1])}. Net hanya pada hari dengan minimal ${MIN_LABELLED} berita berlabel.`}
      actions={<InterimSentimentInfo align="end" />}
    >
      <MentionTrend rows={trendRows(data)} series={people.map((p) => SERIES[p.who])} summary={trendSummary(people)} />
    </SectionPanel>
  );
}

function Cell({ cell, numeric }: { cell: CompareCell; numeric: boolean }) {
  return (
    <span className="inline-flex flex-col items-end">
      <span className={numeric ? "num text-fg" : "text-fg"}>{cell.value}</span>
      {cell.note && <span className="text-xs text-fg-subtle">{cell.note}</span>}
    </span>
  );
}

const COMPARE_COLUMNS: Column<CompareRow>[] = [
  { key: "label", header: "Metrik", render: (r) => <span className="font-semibold text-fg">{r.label}</span> },
  { key: "presiden", header: "Presiden", align: "right", render: (r) => <Cell cell={r.presiden} numeric={r.numeric} /> },
  { key: "wapres", header: "Wapres", align: "right", render: (r) => <Cell cell={r.wapres} numeric={r.numeric} /> },
];

/** "Bandingkan" metrics table: the same measures for both persons, side by side. */
function CompareTable({ rows, spanLabel }: { rows: CompareRow[]; spanLabel: string }) {
  return (
    <SectionPanel
      title="Bandingkan metrik"
      description={`Rentang ${spanLabel}. Share of voice dari berita yang menyebut pejabat mana pun; net sentimen dari kurasi bila ada, selain itu label sikap berita.`}
      actions={<InterimSentimentInfo align="end" />}
    >
      <Table caption="Metrik Presiden dan Wapres berdampingan" columns={COMPARE_COLUMNS} rows={rows} rowKey={(r) => r.key} dense />
    </SectionPanel>
  );
}

function Presiden({ page, view, query, onPick }: { page: OlrPresidenPage; view: View; query: string; onPick: (v: View) => void }) {
  const { data, dateline, spanLabel } = page;
  const { presiden, wapres } = data.persons;
  const source = `Sumber: berita pipeline (RSS/GDELT) yang menyebut ${PERSONS.presiden.callName} / ${PERSONS.wapres.callName} atau nama lengkapnya`;
  const pending = <SourcePending what={PENDING} note="Bagian President Watch versi lama ini tampil setelah sumber datanya masuk ke sistem." />;
  if (view === "bandingkan") {
    const both = [presiden, wapres];
    return (
      <div className="space-y-6 md:space-y-8">
        <PersonSwitch view={view} persons={data.persons} onPick={onPick} />
        <BlufCard eyebrow={dateline} title={compareHeadline(presiden.mentions, wapres.mentions)} meta={source}>
          {sentimentSentence(presiden)} {sentimentSentence(wapres)} {statementSentence(presiden)} {statementSentence(wapres)}
        </BlufCard>
        <div className="grid gap-4 lg:grid-cols-2">
          {both.map((p) => (
            <section key={p.who} aria-labelledby={`kpi-${p.who}`} className="min-w-0 space-y-3">
              <div className="flex items-center gap-3">
                <Avatar name={p.name} images={p} size={40} />
                <div className="min-w-0">
                  <h2 id={`kpi-${p.who}`} className="font-display text-md font-black text-fg">
                    {p.name}
                  </h2>
                  <p className="text-sm text-fg-subtle">{p.position}</p>
                </div>
              </div>
              <PersonKpis p={p} officialArticles={data.officialArticles} spanLabel={spanLabel} compact />
            </section>
          ))}
        </div>
        <CompareTable rows={compareRows(presiden, wapres)} spanLabel={spanLabel} />
        <TrendPanel data={data} people={both} />
        <Reveal className="grid gap-4 lg:grid-cols-2">
          {both.map((p) => (
            <IssuesPanel key={p.who} p={p} query={query} />
          ))}
          {both.map((p) => (
            <NewsPanel key={p.who} p={p} />
          ))}
          {both.map((p) => (
            <StatementsPanel key={p.who} p={p} query={query} />
          ))}
        </Reveal>
        {pending}
      </div>
    );
  }

  const p = data.persons[view];
  return (
    <div className="space-y-6 md:space-y-8">
      <PersonSwitch view={view} persons={data.persons} onPick={onPick} />
      <BlufCard
        eyebrow={dateline}
        title={personHeadline(p.role, p.mentions, p.prevMentions, p.issues[0]?.label ?? null)}
        status={{
          label: "Share of voice",
          value: p.share === null ? "—" : `${fmtNumber(p.share, { digits: 1 })}%`,
          tone: "accent",
          chip: <StatusChip tone="accent">{fmtNumber(data.officialArticles)} berita pejabat</StatusChip>,
        }}
        meta={source}
      >
        {p.share !== null &&
          `${fmtNumber(p.share, { digits: 1 })}% dari ${fmtNumber(data.officialArticles)} berita yang menyebut pejabat mana pun menyebut ${p.role}. `}
        {sentimentSentence(p)} {statementSentence(p)}
      </BlufCard>
      <PersonKpis p={p} officialArticles={data.officialArticles} spanLabel={spanLabel} />
      <Reveal className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          <TrendPanel data={data} people={[p]} />
          <StatementsPanel p={p} query={query} />
        </div>
        <div className="min-w-0 space-y-4">
          <IssuesPanel p={p} query={query} />
          <NewsPanel p={p} />
        </div>
      </Reveal>
      {pending}
    </div>
  );
}

export default function PresidenPage() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const query = rangeQuery(sp);
  const q = useOlr<OlrPresiden>(`/api/olr/presiden${query}`);
  const page = q.data?.page as OlrPresidenPage | null | undefined;
  // Both persons are in the payload: ?p= switches the view without a data call.
  const view = parseView(sp.get("p") ?? undefined);
  const pick = (v: View) => {
    const next = new URLSearchParams(sp);
    if (v === "presiden") next.delete("p");
    else next.set("p", v);
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  return (
    <div className={q.loading ? "opacity-60 transition-opacity" : undefined}>
      {page ? <Presiden page={page} view={view} query={query} onPick={pick} /> : <EmptyState description="Belum ada edisi yang dimuat." />}
    </div>
  );
}
