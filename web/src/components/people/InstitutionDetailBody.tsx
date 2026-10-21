import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import type { InstitutionDetail } from "@/lib/queries/people";
import { AlignmentBar } from "./bits";
import type { AlignmentCounts } from "./model";
import { SentimentByScope } from "./SentimentByScope";
import { withParams } from "./url";

/** Institution drawer body: statement mix -> sentiment per scope -> officials (each links to its profile). */
export function InstitutionDetailBody({ inst, counts, date }: { inst: InstitutionDetail; counts: AlignmentCounts; date: string }) {
  return (
    <div className="space-y-8">
      <section aria-labelledby="ki-st" className="space-y-3">
        <h3 id="ki-st" className="text-sm font-bold text-fg">
          Pernyataan di edisi ini
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AlignmentBar counts={counts} className="justify-start" />
          {counts.total > 0 && (
            <ButtonLink
              href={withParams("/tokoh", {
                d: date,
                tab: "register",
                inst: inst.abbr,
              })}
              variant="secondary"
              size="sm"
            >
              Buka di register
            </ButtonLink>
          )}
        </div>
      </section>

      <section aria-labelledby="ki-sent" className="space-y-3">
        <h3 id="ki-sent" className="text-sm font-bold text-fg">
          Sentimen bersih per cakupan
        </h3>
        <SentimentByScope rows={inst.sentiment} />
      </section>

      <section aria-labelledby="ki-off" className="space-y-3">
        <h3 id="ki-off" className="text-sm font-bold text-fg">
          Pejabat
        </h3>
        {inst.officials.length ? (
          <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line">
            {inst.officials.map((o) => (
              <li key={o.slug}>
                <Link
                  href={withParams(`/tokoh/${encodeURIComponent(o.slug)}`, {
                    d: date,
                  })}
                  className="block px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken"
                >
                  <span className="font-semibold text-fg">{o.name}</span>
                  {o.position && <span className="block text-sm text-fg-subtle">{o.position}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-subtle">Belum ada data pejabat untuk instansi ini.</p>
        )}
      </section>
    </div>
  );
}
