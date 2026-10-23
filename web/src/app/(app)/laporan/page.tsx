import type { Metadata } from "next";
import { CircleAlert, FilePlus2 } from "lucide-react";
import { BriefInbox } from "@/components/reports/BriefInbox";
import { PeriodPanel } from "@/components/reports/PeriodPanel";
import { SubmitButton } from "@/components/reports/SubmitButton";
import { PageHeader, SectionPanel, Tabs } from "@/components/ui";
import { can, requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { editionsIn, resolvePageRange } from "@/lib/queries/range";
import { countBriefs, listBriefs } from "@/lib/queries/reports";
import { createDraftFromEditionAction } from "@/lib/reports/actions";
import { STATUS_TABS, parseStatusTab } from "@/lib/reports/workflow";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Laporan" };

const GALAT = {
  edisi: "Edisi tidak ditemukan; draf tidak dibuat.",
  periode: "Pilih periode (3, 7, 30 hari atau rentang) di bilah atas; laporan periode tidak dibuat.",
  "periode-kosong": "Tidak ada edisi dalam periode itu; laporan periode tidak dibuat.",
} as const;

function takeaway(counts: Record<"draft" | "in_review" | "published", number>): string {
  if (counts.in_review > 0) return "Ada brief yang menunggu persetujuan — tinjau sebelum diterbitkan.";
  if (counts.draft > 0) return "Tidak ada yang menunggu persetujuan; draf siap dilengkapi dan diajukan.";
  if (counts.published > 0) return "Semua brief sudah terbit.";
  return "Belum ada brief. Mulai dengan draf dari edisi terbaru.";
}

export default async function LaporanPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = parseStatusTab(first(sp.tab));
  const [counts, rows, page, fourEyes] = await Promise.all([
    countBriefs(user),
    listBriefs(tab, user),
    resolvePageRange(sp),
    getSetting("four_eyes"),
  ]);
  // Day mode: the selected edition gets the daily draft button. Range mode: the period panel holds the one primary action.
  const edition = page?.state.mode === "day" ? page.state.date : null;
  const editions = page?.state.mode === "range" ? await editionsIn(page.span) : [];
  const galat = first(sp.galat);
  const drafter = can(user, "buat_draf_laporan");

  return (
    <>
      <PageHeader
        eyebrow="Laporan · Brief mana yang perlu disusun, disetujui, diterbitkan?"
        title={takeaway(counts)}
        description={
          fourEyes.enabled
            ? "Prinsip empat mata aktif: brief disetujui oleh orang yang tidak ikut menulis atau mengajukannya."
            : "Draf diajukan, disetujui, lalu terbit terkunci dan bisa diunduh sebagai PDF bertanda air."
        }
      />

      {galat && Object.hasOwn(GALAT, galat) && (
        <p role="alert" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm font-semibold text-negative-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" /> {GALAT[galat as keyof typeof GALAT]}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <div className="space-y-4">
          {!drafter && (
            <SectionPanel title="Akses baca">
              <p className="text-sm text-fg-muted">
                Peran Anda membaca laporan dan mengunduh yang sudah terbit. Draf disusun Operator, Analyst atau Admin.
              </p>
            </SectionPanel>
          )}
          {drafter && edition && (
            <SectionPanel
              title="Generate cepat: Daily Brief"
              description={`Draf brief harian dari edisi ${fmtDate(edition, "d MMM yyyy")}; langsung terbuka di editor untuk dilengkapi.`}
            >
              <form action={createDraftFromEditionAction}>
                <input type="hidden" name="d" value={edition} />
                <SubmitButton icon={<FilePlus2 aria-hidden className="size-4" />}>
                  Buat draft dari edisi {fmtDate(edition, "d MMM")}
                </SubmitButton>
              </form>
            </SectionPanel>
          )}
          {drafter && page && <PeriodPanel page={page} editions={editions} sp={sp} />}
        </div>

        <section aria-label={STATUS_TABS.find((t) => t.value === tab)?.label} className="min-w-0">
          <Tabs label="Status brief" tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.value] }))} className="mb-4" />
          <BriefInbox rows={rows} status={tab} userId={user.id} fourEyes={fourEyes.enabled} />
        </section>
      </div>
    </>
  );
}
