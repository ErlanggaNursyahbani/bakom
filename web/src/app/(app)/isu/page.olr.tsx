"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { EmptyState, PageHeader, SectionPanel, SourcePending, StepTabs } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { TopicRiskStep } from "@/components/issues/ActorPanels";
import { ActorFilters, ActorTable, SnaMap } from "@/components/issues/ActorNetwork";
import { filterActorDb } from "@/components/issues/actorDb";
import { isStance } from "@/components/issues/actors";
import { IssueDrawer } from "@/components/issues/IssueDrawer";
import { IssueListStep } from "@/components/issues/IssueListStep";
import { IsuPeriodView } from "@/components/issues/IsuPeriodView";
import { hrefWith, type QueryState } from "@/components/issues/model";
import { ProfileMatchList, ProfileView } from "@/components/issues/ProfileView";
import { ProfilingBox } from "@/components/issues/ProfilingBox";
import type { ProfileReport } from "@/components/issues/profile";
import type { IssueDetail } from "@/lib/queries/issues";
import { fmtDate, fmtNumber } from "@/lib/format";
import { useOlr, useOlrAudit, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { Json, OlrIsu, OlrIsuPage } from "@/lib/olr/types";

// OLR build: /isu rendered in the browser from one GET /api/olr/isu call (same sections as (app)/isu/page.tsx).
// The server resolves ?step=, ?q= (profiling) and ?item= (drawer); the actor filters (?isu ?sikap ?urut) and the
// issue-list filters run here on the payload. The page writes production's audit entries (actor.profile, drawer view)
// once per URL it shows, as the server page does on every render. Dates arrive as ISO strings, which the
// lib/format helpers these components use accept (hence the Json<T> → T casts).

const STEPS = [
  { value: "aktor", label: "Aktor & jaringan" },
  { value: "isu", label: "Daftar isu" },
  { value: "topik", label: "Topik × risiko" },
] as const;

function Isu({ data, sp }: { data: Json<OlrIsuPage>; sp: QueryState }) {
  const { state, step, canProfile, actors, profile } = data;
  const day = state.mode === "day" ? state.date : null;
  const { query, rawQuery, match, report } = profile;
  const current = match?.kind === "found" ? match.actor : null;

  const issueParam = typeof sp.isu === "string" ? sp.isu : undefined;
  const stanceParam = typeof sp.sikap === "string" ? sp.sikap : undefined;
  const filters = {
    issue: issueParam && data.issueKeys.includes(issueParam) ? issueParam : null,
    stance: isStance(stanceParam) ? stanceParam : null,
  };
  const filtered = filterActorDb(actors, filters);
  const snaHref = `${hrefWith("/isu", sp, current && !filtered.some((a) => a.key === current.key) ? { isu: null, sikap: null, step: null } : { step: null })}#sna`;

  const kontra = actors.filter((a) => a.stance === "kontra").length;
  const band = (["tinggi", "sedang"] as const).map((b) => ({ b, n: actors.filter((a) => a.risk?.band === b).length })).find((x) => x.n > 0);
  const registerLabel = data.registerDate ? `register pernyataan ${fmtDate(data.registerDate)}` : "register pernyataan (belum ada)";
  const detail = data.detail;

  let profileBody: ReactNode = null;
  if (report) {
    profileBody = <ProfileView report={report as unknown as ProfileReport} sp={sp} snaHref={snaHref} registerDate={data.registerDate} />;
  } else if (match && match.kind !== "found" && query) {
    profileBody = <ProfileMatchList query={query} match={match} sp={sp} />;
  } else if (canProfile && rawQuery && !query) {
    profileBody = <p className="text-sm font-semibold text-negative-fg">Isi nama aktor/akun dulu (min. 2 huruf).</p>;
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <PageHeader
        eyebrow={`Issue & Actor Discovery · ${data.rangeLabel}`}
        title={
          actors.length > 0
            ? `${fmtNumber(actors.length)} aktor terpetakan; ${fmtNumber(kontra)} KONTRA pemerintah${band ? `, ${fmtNumber(band.n)} berisiko ${band.b}` : ""}.`
            : "Belum ada aktor terpetakan di periode ini."
        }
        description="Profiling satu aktor, database pejabat dan instansi dengan klasifikasi PRO/NETRAL/KONTRA, dan peta jaringan ke isu. Semua dari data asli: register pernyataan dan berita pipeline."
        meta={`Sebutan berita ${data.windowLabel} · ${fmtNumber(data.scanned)} artikel dipindai · ${registerLabel}`}
      />

      <div id="profiling" className="scroll-mt-24">
        <SectionPanel
          tone="cream"
          title="Profiling aktor"
          description="Nama pejabat, instansi, atau penutur register → Profiling Report 19 bagian dari data asli, dengan celah data yang jujur."
        >
          <ProfilingBox key={query ?? ""} initialQuery={query ?? ""} names={actors.map((a) => a.name)} canProfile={canProfile}>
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
              meta={`${fmtNumber(filtered.length)} dari ${fmtNumber(actors.length)} aktor`}
            >
              <div className="space-y-4">
                <ActorFilters actors={actors} filters={filters} sp={sp} />
                <ActorTable
                  rows={filtered}
                  sp={sp}
                  sort={typeof sp.urut === "string" ? sp.urut : null}
                  canProfile={canProfile}
                  current={current?.key ?? null}
                />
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

      {step === "isu" &&
        (day && data.cfg && data.rows ? (
          <IssueListStep rows={data.rows} history={new Map(Object.entries(data.history ?? {}))} cfg={data.cfg} sp={sp} />
        ) : data.period ? (
          <IsuPeriodView vm={data.period} span={data.span} coverage={data.coverage} sp={sp} />
        ) : null)}

      {step === "topik" &&
        (day ? (
          <TopicRiskStep
            rows={data.rows ?? []}
            clusters={data.clusters ?? []}
            registerMeta={data.registerDate ? `Register pernyataan ${fmtDate(data.registerDate)}` : null}
          />
        ) : (
          <EmptyState description="Topik × risiko dihitung per hari. Pilih satu tanggal di bilah atas." />
        ))}

      {detail && day && <IssueDrawer detail={detail as unknown as IssueDetail} date={day} closeHref={hrefWith("/isu", sp, { item: null })} />}
    </div>
  );
}

export default function IsuPage() {
  const sp = useSearchParams();
  const q = useOlr<OlrIsu>(olrApi.isu(sp));
  // isu/page.tsx: actor.profile whenever ?q= resolved to a match, the drawer view whenever ?item= opened one.
  const cur = q.isStale ? undefined : q.data?.page;
  const match = cur?.profile.match;
  const day = cur?.state.mode === "day" ? cur.state.date : null;
  const key = sp.toString();
  useOlrAudit(
    cur && match
      ? { action: "actor.profile", targetId: match.kind === "found" ? match.actor.key : null, meta: { d: cur.span.to, result: match.kind } }
      : null,
    key,
  );
  useOlrAuditView(cur?.detail && day ? `/isu/${cur.detail.issue.key}` : null, { d: day!, via: "drawer" }, key);
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const page = q.data.page;
  return (
    <div>
      {page ? (
        <Isu data={page} sp={Object.fromEntries(sp)} />
      ) : (
        <>
          <PageHeader eyebrow="Issue & Actor Discovery" title="Belum ada edisi." />
          <EmptyState description="Aktor dan isu akan muncul setelah edisi pertama dimuat." />
        </>
      )}
    </div>
  );
}
