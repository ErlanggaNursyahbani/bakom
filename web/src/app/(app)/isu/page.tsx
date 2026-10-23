import type { ReactNode } from "react";
import { EmptyState, PageHeader, SectionPanel, SourcePending, StepTabs } from "@/components/ui";
import { TopicRiskStep } from "@/components/issues/ActorPanels";
import { ActorFilters, ActorTable, SnaMap } from "@/components/issues/ActorNetwork";
import { filterActorDb, matchActor, parseProfileQuery } from "@/components/issues/actorDb";
import { isStance, stanceByCluster } from "@/components/issues/actors";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { IssueListStep } from "@/components/issues/IssueListStep";
import { IsuPeriod } from "@/components/issues/IsuPeriod";
import { hrefWith, isIssueKey } from "@/components/issues/model";
import { ProfileMatchList, ProfileView } from "@/components/issues/ProfileView";
import { ProfilingBox } from "@/components/issues/ProfilingBox";
import { auditView, writeAudit } from "@/lib/audit";
import { can, requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import { first, type SearchParams } from "@/lib/page";
import { getActorProfile, loadActorData } from "@/lib/queries/actors";
import { getIssueDetail, listIssueSnapshots, listVmHistory } from "@/lib/queries/issues";
import { resolvePageRange } from "@/lib/queries/range";
import { rangeLabel } from "@/lib/range";
import { getViralConfig } from "@/lib/settings";

/** Editions in the VM sparkline of each issue row. */
const TREND_EDITIONS = 7;

const STEPS = [
  { value: "aktor", label: "Aktor & jaringan" },
  { value: "isu", label: "Daftar isu" },
  { value: "topik", label: "Topik × risiko" },
] as const;
type Step = (typeof STEPS)[number]["value"];

function parseStep(v: string | undefined): Step {
  return STEPS.find((s) => s.value === v)?.value ?? "aktor";
}

// Owner: overview-issues
export default async function IsuPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (!page) {
    return (
      <>
        <PageHeader eyebrow="Issue & Actor Discovery" title="Belum ada edisi." />
        <EmptyState description="Aktor dan isu akan muncul setelah edisi pertama dimuat." />
      </>
    );
  }
  const day = page.state.mode === "day" ? page.state.date : null;
  const step = parseStep(first(sp.step));
  const canProfile = can(user, "profiling_aktor");
  const data = await loadActorData(page);

  // Profiling (?q=): resolved against public actors only; every profile view is audited.
  const rawQuery = first(sp.q)?.trim() ?? "";
  const query = parseProfileQuery(rawQuery);
  const match = canProfile && query ? matchActor(data.actors, query) : null;
  const current = match?.kind === "found" ? match.actor : null;
  const report = current ? await getActorProfile(data, current) : null;
  if (match) {
    await writeAudit({
      actorId: user.id,
      action: "actor.profile",
      targetType: "actor",
      targetId: current?.key ?? null,
      // The typed text is not stored: it may be a private person's name.
      meta: { d: page.span.to, result: match.kind },
    });
  }

  const [issueParam, stanceParam] = [first(sp.isu), first(sp.sikap)];
  const filters = {
    issue: issueParam && data.issueLabel.has(issueParam) ? issueParam : null,
    stance: isStance(stanceParam) ? stanceParam : null,
  };
  const filtered = filterActorDb(data.actors, filters);
  const snaHref = `${hrefWith("/isu", sp, current && !filtered.some((a) => a.key === current.key) ? { isu: null, sikap: null, step: null } : { step: null })}#sna`;

  const kontra = data.actors.filter((a) => a.stance === "kontra").length;
  const band = (["tinggi", "sedang"] as const).map((b) => ({ b, n: data.actors.filter((a) => a.risk?.band === b).length })).find((x) => x.n > 0);
  const windowLabel = fmtWindow(data.window);
  const registerLabel = data.registerDate ? `register pernyataan ${fmtDate(data.registerDate)}` : "register pernyataan (belum ada)";

  // Issue steps keep the existing views: the one-day list + drawer, or the period table.
  const selected = first(sp.item);
  const issueStep = day !== null && step !== "aktor";
  const [rows, history, cfg, detail] = await Promise.all([
    issueStep ? listIssueSnapshots(day) : [],
    issueStep ? listVmHistory(day, TREND_EDITIONS) : new Map<string, (number | null)[]>(),
    issueStep ? getViralConfig() : null,
    // The Overview links to /isu?item=<key> without a step: the drawer opens on any step.
    day && isIssueKey(selected) ? getIssueDetail(day, selected) : null,
  ]);
  if (detail && day) await auditView(user.id, `/isu/${detail.issue.key}`, { d: day, via: "drawer" });

  let profileBody: ReactNode = null;
  if (report) {
    profileBody = <ProfileView report={report} sp={sp} snaHref={snaHref} registerDate={data.registerDate} />;
  } else if (match && match.kind !== "found" && query) {
    profileBody = <ProfileMatchList query={query} match={match} sp={sp} />;
  } else if (canProfile && rawQuery && !query) {
    profileBody = <p className="text-sm font-semibold text-negative-fg">Isi nama aktor/akun dulu (min. 2 huruf).</p>;
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <PageHeader
        eyebrow={`Issue & Actor Discovery · ${rangeLabel(page.state)}`}
        title={
          data.actors.length > 0
            ? `${fmtNumber(data.actors.length)} aktor terpetakan; ${fmtNumber(kontra)} KONTRA pemerintah${band ? `, ${fmtNumber(band.n)} berisiko ${band.b}` : ""}.`
            : "Belum ada aktor terpetakan di periode ini."
        }
        description="Profiling satu aktor, database pejabat dan instansi dengan klasifikasi PRO/NETRAL/KONTRA, dan peta jaringan ke isu. Semua dari data asli: register pernyataan dan berita pipeline."
        meta={`Sebutan berita ${windowLabel} · ${fmtNumber(data.scanned)} artikel dipindai · ${registerLabel}`}
      />

      <div id="profiling" className="scroll-mt-24">
        <SectionPanel
          tone="cream"
          title="Profiling aktor"
          description="Nama pejabat, instansi, atau penutur register → Profiling Report 19 bagian dari data asli, dengan celah data yang jujur."
        >
          <ProfilingBox key={query ?? ""} initialQuery={query ?? ""} names={data.actors.map((a) => a.name)} canProfile={canProfile}>
            {profileBody}
          </ProfilingBox>
        </SectionPanel>
      </div>

      <StepTabs label="Alur discovery" param="step" tabs={STEPS.map((t) => ({ ...t }))} defaultValue="aktor" />

      {step === "aktor" && (
        <>
          <div id="database" className="scroll-mt-24">
            <SectionPanel
              title="Database aktor"
              description={`Pejabat dan instansi dari ${registerLabel} dan sebutan berita pipeline. Klasifikasi: sejalan = PRO, menekan = KONTRA, lainnya = NETRAL. Risiko = porsi KONTRA × volume sebutan.`}
              meta={`${fmtNumber(filtered.length)} dari ${fmtNumber(data.actors.length)} aktor`}
            >
              <div className="space-y-4">
                <ActorFilters actors={data.actors} filters={filters} sp={sp} />
                <ActorTable rows={filtered} sp={sp} sort={first(sp.urut) ?? null} canProfile={canProfile} current={current?.key ?? null} />
                <p className="meta">Pengaruh = artikel yang menyebut aktor · Relasi = isu terkait · Risiko tanpa pernyataan = belum dinilai</p>
              </div>
            </SectionPanel>
          </div>
          <div id="sna" className="scroll-mt-24">
            <SectionPanel
              title="Peta jaringan sosial (SNA)"
              description="Aktor ↔ isu dari pernyataan register dan berita yang menyebut aktor pada isu itu. Mengikuti filter di atas."
            >
              <SnaMap actors={filtered} current={current?.key ?? null} sp={sp} canProfile={canProfile} kl={data.kl} />
            </SectionPanel>
          </div>
          <SourcePending what="Relasi antar akun media sosial (amplifikasi, reply)" note="Konektor medsos menyimpan unggahan tanpa identitas akun, jadi jaringan antar akun belum bisa dipetakan." />
        </>
      )}

      {step === "isu" && (day && cfg ? <IssueListStep rows={rows} history={history} cfg={cfg} sp={sp} /> : <IsuPeriod page={page} sp={sp} />)}

      {step === "topik" &&
        (day ? (
          <TopicRiskStep
            rows={rows}
            clusters={stanceByCluster(data.statements)}
            registerMeta={data.registerDate ? `Register pernyataan ${fmtDate(data.registerDate)}` : null}
          />
        ) : (
          <EmptyState description="Topik × risiko dihitung per hari. Pilih satu tanggal di bilah atas." />
        ))}

      {detail && day && <IssueDrawer detail={detail} date={day} closeHref={hrefWith("/isu", sp, { item: null })} />}
    </div>
  );
}
