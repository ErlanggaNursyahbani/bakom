import type { Metadata } from "next";
import { CircleAlert, FilePlus2 } from "lucide-react";
import { BriefInbox } from "@/components/reports/BriefInbox";
import { SubmitButton } from "@/components/reports/SubmitButton";
import { PageHeader, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { resolveEditionDate } from "@/lib/edition";
import { fmtDate } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { countBriefs, listBriefs } from "@/lib/queries/reports";
import { createDraftFromEditionAction } from "@/lib/reports/actions";
import { STATUS_TABS, parseStatusTab } from "@/lib/reports/workflow";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Laporan" };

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
  const [counts, rows, edition, fourEyes] = await Promise.all([
    countBriefs(user),
    listBriefs(tab, user),
    resolveEditionDate(sp.d),
    getSetting("four_eyes"),
  ]);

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
        actions={
          edition && (
            <form action={createDraftFromEditionAction}>
              <input type="hidden" name="d" value={edition} />
              <SubmitButton icon={<FilePlus2 aria-hidden className="size-4" />}>
                Buat draft dari edisi {fmtDate(edition, "d MMM")}
              </SubmitButton>
            </form>
          )
        }
      />

      {first(sp.galat) === "edisi" && (
        <p role="alert" className="mb-6 flex items-center gap-2 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm font-semibold text-negative-fg">
          <CircleAlert aria-hidden className="size-4" /> Edisi tidak ditemukan; draf tidak dibuat.
        </p>
      )}

      <Tabs
        label="Status brief"
        tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.value] }))}
        className="mb-6"
      />

      <section aria-label={STATUS_TABS.find((t) => t.value === tab)?.label}>
        <BriefInbox rows={rows} status={tab} userId={user.id} fourEyes={fourEyes.enabled} />
      </section>
    </>
  );
}
