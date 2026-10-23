import { BarList, SectionPanel } from "@/components/ui";
import { fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { OfficialMention } from "@/lib/queries/live";
import { NetValue } from "./bits";
import type { GroupSentiment } from "./model";
import { withParams } from "./url";

/** "Sentimen per kelompok pejabat": mean net comments and mean net news of the group's measured officials. */
export function GroupSentimentPanel({ rows, from }: { rows: GroupSentiment[]; from: string | null }) {
  return (
    <SectionPanel
      title="Sentimen per kelompok pejabat"
      description="Rata-rata net tiap pejabat yang terukur, per kelompok. Komentar dan berita dihitung terpisah."
      meta={from ? `sentimen edisi ${from}` : undefined}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Belum ada sentimen pejabat yang terukur untuk tanggal ini.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">Rata-rata net sentimen per kelompok pejabat</caption>
          <thead>
            <tr className="border-b border-line-strong text-left">
              <th scope="col" className="label-caps pb-2 font-normal">Kelompok</th>
              <th scope="col" className="label-caps pb-2 text-right font-normal">Komentar</th>
              <th scope="col" className="label-caps hidden pb-2 text-right font-normal sm:table-cell">Berita</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((g) => (
              <tr key={g.group ?? "lainnya"}>
                <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                  <span className="block font-semibold text-fg">{g.label}</span>
                  <span className="text-xs text-fg-subtle">{fmtNumber(g.measured)} pejabat terukur</span>
                </th>
                <td className="py-2.5 text-right">
                  <NetValue value={g.comments?.avg ?? null} />
                  {g.comments && <span className="block text-xs text-fg-subtle">n {fmtNumber(g.comments.n)}</span>}
                </td>
                <td className="hidden py-2.5 text-right sm:table-cell">
                  <NetValue value={g.news?.avg ?? null} />
                  {g.news && <span className="block text-xs text-fg-subtle">n {fmtNumber(g.news.n)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </SectionPanel>
  );
}

/** "Gubernur paling disorot": governors named in the window's pipeline articles. */
export function GovernorsPanel({ rows, win, keep }: { rows: OfficialMention[]; win: LiveWindow; keep: Record<string, string> }) {
  return (
    <SectionPanel title="Gubernur paling disorot" description={`Berita pipeline ${fmtWindow(win)} yang menyebut nama gubernur`}>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Tidak ada gubernur terdaftar yang disebut berita di jendela ini.</p>
      ) : (
        <BarList
          label="Gubernur paling banyak disebut"
          items={rows.map((g) => ({
            key: g.slug,
            label: g.name,
            sublabel: g.position?.replace(/^gubernur\s+/i, "") ?? undefined,
            value: g.mentions,
            display: `${fmtNumber(g.mentions)} berita`,
            href: withParams(`/kl/${g.slug}`, keep),
            color: "var(--chart-2)",
          }))}
        />
      )}
    </SectionPanel>
  );
}
