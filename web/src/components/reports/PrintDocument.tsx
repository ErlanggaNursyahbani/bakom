import { BrandLockup } from "@/components/shell/BrandMark";
import { fmtDateLong, fmtDateTime } from "@/lib/format";
import type { BriefDetail, StoredSection } from "@/lib/queries/reports";
import { readPeriod } from "@/lib/reports/period";
import { fmtCoverage } from "@/lib/range";
import { reportLabel } from "@/lib/reports/quick";
import { Markdown } from "./Markdown";

const STATUS_NOTE = { draft: "DRAF — belum diajukan", in_review: "DRAF — menunggu persetujuan" } as const;

export interface WatermarkInfo {
  email: string;
  at: Date;
  id: string;
}

/** A4 brief in the Bakom report style: lockup + classification, navy band with gold rule, sections. */
export function PrintDocument({ brief, version, sections, watermark }: { brief: BriefDetail; version: number; sections: StoredSection[]; watermark: WatermarkInfo }) {
  const product = reportLabel(brief.kind, brief.provenance);
  const dataAsOf = fmtDateTime(brief.asOf ?? brief.editionAsOf);
  const period = readPeriod(brief.provenance);
  const mark = `${watermark.email} · ${fmtDateTime(watermark.at)} · ID ${watermark.id}`;
  return (
    <article className="pr-sheet">
      <div className="pr-watermark" aria-hidden>
        <div>
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i}>{mark}</span>
          ))}
        </div>
      </div>

      <header>
        <div className="pr-head-top">
          <BrandLockup width={170} />
          <div className="pr-class">
            <span className="pr-badge">TERBATAS</span>
            {brief.classification && <span>{brief.classification}</span>}
          </div>
        </div>
        <div className="pr-band">
          <p className="pr-eyebrow">{product} · Kedeputian I · Monitoring &amp; Narasi</p>
          <h1>{brief.title}</h1>
          <p className="pr-dateline">
            {period ? fmtCoverage(period.coverage) : `Edisi ${fmtDateLong(brief.editionDate)}`} · Data per {dataAsOf} · Versi {version}
          </p>
        </div>
      </header>

      {brief.status !== "published" && <p className="pr-draft">{STATUS_NOTE[brief.status]} · bukan dokumen terbit.</p>}

      {sections.map((s) => (
        <section key={s.key} className="pr-section">
          <h2>{s.heading}</h2>
          <Markdown source={s.body_md} />
        </section>
      ))}

      <footer className="pr-foot-screen">
        BAKOM RI · Kedeputian I · {product} · Data per {dataAsOf}
      </footer>
    </article>
  );
}
