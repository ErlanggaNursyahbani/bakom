import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  FallbackNote,
  InterimSentimentInfo,
  InterimSentimentNote,
  KPI,
  KPIRow,
  LevelChip,
  PageHeader,
  Reveal,
  Table,
  type Column,
} from "@/components/ui";
import { ArahanList } from "@/components/overview/ArahanList";
import { HariIniPeriod } from "@/components/overview/HariIniPeriod";
import { VmRankChart } from "@/components/overview/VmRankChart";
import { countDelta } from "@/components/overview/model";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { Delta, IssueName, IssueStackList, Pct } from "@/components/issues/parts";
import {
  fmtProvenance,
  hrefWith,
  highestLevel,
  isIssueKey,
  issuesTakeaway,
  issueHref,
  joinId,
  needsAttention,
  sentimentInterim,
  sentimentPending,
  topIssue,
  type IssueRow,
} from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber, fmtSigned, fmtTime } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getIssueDetail } from "@/lib/queries/issues";
import { getOverview } from "@/lib/queries/overview";
import { resolvePageRange } from "@/lib/queries/range";
import { getViralConfig } from "@/lib/settings";
import { LEVEL_CODE } from "@/lib/viral";
import { editionDayLong } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Apa yang harus saya tahu pagi ini?";

const HL: Record<string, string> = { red: "hl-negative", gold: "hl-gold" };

// Owner: overview-issues
export default async function HariIniPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <HariIniPeriod page={page} sp={sp} />;
  // Day mode (the default): the same edition resolveEditionDate() gave.
  const date = page?.state.mode === "day" ? page.state.date : null;
  const [ov, cfg] = await Promise.all([date ? getOverview(date) : null, getViralConfig()]);
  if (!date || !ov) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Belum ada edisi brief." />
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
  const PENDING = "Menunggu label sentimen (Jev)";
  const notes = ov.notes;

  const selected = first(sp.isu);
  const detail = isIssueKey(selected) ? await getIssueDetail(date, selected) : null;
  if (detail) await auditView(user.id, `/isu/${detail.issue.key}`, { d: date, via: "hari-ini" });

  const drawerHref = (r: IssueRow) => hrefWith("/", sp, { isu: r.key });
  const columns: Column<IssueRow>[] = [
    { key: "isu", header: "Isu", render: (r) => <IssueName row={r} />, sortValue: (r) => r.label },
    { key: "vm", header: "VM", align: "right", render: (r) => <span className="num font-semibold">{fmtNumber(r.vm, { digits: 1 })}</span>, sortValue: (r) => r.vm },
    { key: "delta", header: "Δ", align: "right", render: (r) => <Delta value={r.delta} />, sortValue: (r) => r.delta },
    { key: "kontra", header: "Kontra", align: "right", render: (r) => <Pct value={r.kontraPct} />, sortValue: (r) => r.kontraPct },
    { key: "level", header: "Level", render: (r) => <LevelChip level={r.level} /> },
    {
      key: "trigger",
      header: "Pemicu",
      className: "hidden lg:table-cell max-w-[28rem]",
      render: (r) => <span className="line-clamp-2 text-sm text-fg-muted">{r.trigger ?? "—"}</span>,
    },
  ];

  const highTier = issues.filter((r) => r.tier === "red").length;
  const leadOthers = attention.filter((r) => r.key !== top?.key).map((r) => r.label);

  return (
    <>
      <PageHeader
        eyebrow={`Brief pagi · ${editionDayLong(date, await getRunning())}`}
        title={edition.headline ?? issuesTakeaway(issues)}
        description={
          edition.headline && top ? (
            <>
              <span className={top.tier ? HL[top.tier] : undefined}>{top.name}</span> memimpin Viral Meter
              {leadOthers.length > 0 ? <>; berstatus Siaga atau lebih tinggi: {joinId(leadOthers)}.</> : "."}
            </>
          ) : undefined
        }
        meta={`Data s.d. ${fmtTime(edition.asOf)} · ${fmtNumber(issues.length)} isu dipantau`}
        actions={
          ov.dailyBriefId && (
            <ButtonLink href={`/laporan/${ov.dailyBriefId}`} variant="secondary" icon={<FileText aria-hidden />}>
              Buka Daily Brief
            </ButtonLink>
          )
        }
      />

      <KPIRow className="mb-8 md:mb-12">
        <KPI
          label="Status nasional"
          value={status ? LEVEL_CODE[status] : null}
          adornment={
            status && (
              <>
                <LevelChip level={status} />
                {interim && !edition.statusLevel && <InterimSentimentInfo />}
              </>
            )
          }
          // The chip already names the level; the hint says where it comes from (or, once, why it's missing).
          hint={
            !status
              ? pending
                ? PENDING
                : "Level isu belum dihitung: % kontra belum ada"
              : edition.statusLevel
                ? "Level tertinggi edisi"
                : "Level tertinggi di antara isu"
          }
        />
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
        {/* Not "VM tertinggi": the top VM is already the first bar of the chart below (one number, once). */}
        <KPI
          label="Isu bertier Tinggi"
          value={issues.length ? highTier : null}
          unit={issues.length ? "isu" : undefined}
          hint={top ? `VM di atas ${fmtNumber(cfg.tierRedMin)} · dipimpin ${top.label}` : undefined}
          href={hrefWith("/isu", {}, { d: date, tier: "red" })}
        />
        <KPI
          label="Score Narasi"
          value={score.value === null ? null : fmtSigned(score.value, { digits: Number.isInteger(score.value) ? 0 : 1 })}
          delta={score.delta ?? undefined}
          good="up"
          hint={
            score.value === null
              ? "berita daring"
              : score.stale
                ? `berita daring · data per ${fmtDate(score.day)}`
                : "berita daring, % positif − % negatif"
          }
        />
      </KPIRow>

      <Reveal className="grid gap-8 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-12">
        <section aria-labelledby="perlu-perhatian" className="order-1 lg:order-3 lg:col-span-12">
          <SectionHead
            id="perlu-perhatian"
            title="Perlu perhatian"
            note="Isu berstatus Siaga atau Krisis, diurutkan menurut level lalu Viral Meter."
            href={hrefWith("/isu", {}, { d: date })}
            linkLabel="Semua isu"
          />
          {!levelsKnown ? (
            <EmptyState
              className="py-6 md:py-6"
              title={pending ? "Menunggu label sentimen" : "Belum ada isu berlevel"}
              description={
                pending
                  ? "Level Siaga/Krisis dihitung dari % kontra. Daftar ini terisi begitu label sentimen (Jev) edisi ini masuk."
                  : "Daftar ini terisi begitu level isu edisi ini dihitung."
              }
            />
          ) : attention.length === 0 ? (
            <EmptyState title="Tidak ada isu Siaga atau Krisis" description="Semua isu edisi ini berada di level Waspada atau belum diberi level." />
          ) : (
            <>
              {interim && <InterimSentimentNote className="mb-3" />}
              <IssueStackList rows={attention} hrefFor={drawerHref} label="Isu perlu perhatian" className="md:hidden" />
              <Table
                className="hidden md:block"
                caption="Isu berstatus Siaga atau Krisis"
                columns={columns}
                rows={attention}
                rowKey={(r) => r.key}
                rowHref={drawerHref}
                sort={first(sp.sort)}
              />
            </>
          )}
        </section>

        <ArahanList items={ov.arahan} date={date} from={ov.arahanDate} className="order-2 lg:col-span-5 lg:self-start" />

        <section aria-labelledby="peringkat-vm" className="order-3 lg:order-first lg:col-span-7">
          <SectionHead
            id="peringkat-vm"
            title="Peringkat Viral Meter"
            note="Skala 0–100, warna menurut tier. Klik isu untuk detail."
            href={hrefWith("/isu", {}, { d: date })}
            linkLabel="Tabel isu"
          />
          {issues.length === 0 ? (
            <EmptyState />
          ) : (
            <VmRankChart rows={issues} cfg={cfg} hrefFor={(r) => issueHref(r.key, date)} />
          )}
        </section>

        {notes && (notes.summary || notes.findings.length > 0) && (
          <details className="group order-4 rounded-[var(--radius-md)] border border-line bg-surface lg:col-span-12">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-fg hover:bg-sunken/60 md:px-5">
              Ringkasan edisi & temuan
              <ArrowRight aria-hidden className="size-4 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-open:rotate-90" />
            </summary>
            <div className="space-y-6 border-t border-line px-4 py-5 md:px-5">
              <FallbackNote from={notes.date} date={date} />
              {notes.summary && <p className="max-w-[68ch] text-base text-fg">{notes.summary}</p>}
              {notes.findings.length > 0 && (
                <dl className="grid gap-x-8 gap-y-5 md:grid-cols-2">
                  {notes.findings.map((f) => (
                    <div key={f.title + f.body.slice(0, 24)}>
                      <dt className="font-bold text-fg">{f.title}</dt>
                      <dd className="mt-1 text-sm text-fg-muted">{f.body}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {fmtProvenance(notes.provenance) && <p className="meta">Sumber: {fmtProvenance(notes.provenance)}</p>}
            </div>
          </details>
        )}
      </Reveal>

      {detail && <IssueDrawer detail={detail} date={date} closeHref={hrefWith("/", sp, { isu: null })} />}
    </>
  );
}

function SectionHead({ id, title, note, href, linkLabel }: { id: string; title: string; note: string; href: string; linkLabel: string }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div>
        <h2 id={id} className="text-md font-bold text-fg">
          {title}
        </h2>
        <p className="mt-1 text-sm text-fg-muted">{note}</p>
      </div>
      <Link href={href} className="inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-fg">
        {linkLabel}
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </header>
  );
}
