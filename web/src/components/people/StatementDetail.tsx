import Link from "next/link";
import type { ReactNode } from "react";
import { Chip } from "@/components/ui";
import { fmtDateLong } from "@/lib/format";
import { NetValue, ProvenanceNote, SourceLinks } from "./bits";
import { statementClusterLabel, statementLinks, type StatementRow } from "./model";
import { withParams } from "./url";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-2">
      <dt className="text-sm font-semibold text-fg-subtle">{label}</dt>
      <dd className="min-w-0 text-sm text-fg">{children}</dd>
    </div>
  );
}

/** Statement detail body (layer 2 + layer 3 evidence). Used inside the register drawer. */
export function StatementDetail({ s, date }: { s: StatementRow; date: string }) {
  return (
    <div className="space-y-6">
      <p className="text-md text-fg">{s.summary}</p>

      <dl className="divide-y divide-line border-y border-line">
        <Row label="Tanggal">{fmtDateLong(s.date)}</Row>
        <Row label="Penutur">
          {s.officialSlug ? (
            <Link
              href={withParams(`/tokoh/${encodeURIComponent(s.officialSlug)}`, {
                d: date,
              })}
              className="font-semibold underline underline-offset-4"
            >
              {s.officialName ?? s.speakerName}
            </Link>
          ) : (
            (s.speakerName ?? "—")
          )}
          {s.speakerPosition && <span className="block text-fg-muted">{s.speakerPosition}</span>}
        </Row>
        <Row label="Instansi">{s.institutionAbbr ?? "—"}</Row>
        <Row label="Klaster">
          {statementClusterLabel(s.cluster)}
          {s.subtopic && <span className="block text-fg-muted">{s.subtopic}</span>}
        </Row>
        {s.periodTag && <Row label="Periode">{s.periodTag}</Row>}
        <Row label="Respons publik">
          {s.responseNet !== null ? <NetValue value={s.responseNet} className="justify-start" /> : null}
          <span className={s.responseNet !== null ? "ml-2 text-fg-muted" : "text-fg-muted"}>{s.responseLabel ?? "Belum ada data"}</span>
        </Row>
      </dl>

      <section aria-labelledby="st-media">
        <h3 id="st-media" className="text-sm font-bold text-fg mb-2">
          Diberitakan oleh
        </h3>
        {s.outlets.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {s.outlets.map((o) => (
              <li key={o}>
                <Chip>{o}</Chip>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-subtle">Belum ada data.</p>
        )}
      </section>

      <section aria-labelledby="st-src" className="space-y-2">
        <h3 id="st-src" className="text-sm font-bold text-fg">
          Sumber
        </h3>
        <SourceLinks urls={statementLinks(s)} />
        <ProvenanceNote provenance={s.provenance} />
      </section>
    </div>
  );
}
