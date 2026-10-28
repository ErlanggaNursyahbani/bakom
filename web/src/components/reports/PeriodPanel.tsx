import { CalendarRange, FilePlus2 } from "lucide-react";
import { ButtonLink, Card, SectionLegend } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { SearchParams } from "@/lib/page";
import type { EditionDay } from "@/lib/queries/editions";
import type { PageRange } from "@/lib/queries/range";
import { createPeriodDraftAction } from "@/lib/reports/actions";
import { periodTitle } from "@/lib/reports/period";
import { PRESETS, addDays, fmtCoverage, hrefWith, rangeDays, rangeParams, type Preset } from "@/lib/range";
import { SubmitButton } from "./SubmitButton";

const KIND = {
  curated: { label: "Edisi kurasi", fill: "bg-[var(--chart-1)]" },
  pipeline: { label: "Edisi pipeline", fill: "bg-[var(--chart-2)]" },
} as const;

const LEGEND = [
  { label: KIND.curated.label, color: "var(--chart-1)" },
  { label: KIND.pipeline.label, color: "var(--chart-2)" },
  { label: "Tanpa data", color: "var(--line-strong)", shape: "dash" as const },
];

/** One cell per day of the period: filled = an edition exists (by kind), dashed outline = no data. */
function CoverageStrip({ days, editions }: { days: string[]; editions: EditionDay[] }) {
  const kind = new Map(editions.map((e) => [e.date, e.kind]));
  const missing = days.filter((d) => !kind.has(d));
  const summary = `${editions.length} dari ${days.length} hari punya edisi${missing.length ? `; tanpa data: ${missing.map((d) => fmtDate(d, "d MMM")).join(", ")}` : ""}.`;
  return (
    <figure className="min-w-0">
      <div role="img" aria-label={`Cakupan data: ${summary}`} className="grid h-9 gap-0.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => {
          const k = kind.get(d);
          return (
            <span
              key={d}
              title={`${fmtDate(d, "EEEE, d MMM")} · ${k ? KIND[k].label : "tanpa data"}`}
              className={k ? `rounded-[var(--radius-sm)] ${KIND[k].fill}` : "rounded-[var(--radius-sm)] border border-dashed border-line-strong"}
            />
          );
        })}
      </div>
      <figcaption className="meta mt-2 flex justify-between gap-2">
        <span>{fmtDate(days[0], "d MMM")}</span>
        <span>{fmtDate(days[days.length - 1], "d MMM")}</span>
      </figcaption>
    </figure>
  );
}

/**
 * "Laporan periode" on /laporan. Range mode (top-bar chooser on 3/7/30 hari or a custom range): coverage of
 * the period and the button that drafts the report. Day mode: links that switch the chooser to a preset.
 */
export function PeriodPanel({
  page,
  editions,
  sp,
  action = createPeriodDraftAction,
}: {
  page: PageRange;
  editions: EditionDay[];
  sp: Awaited<SearchParams>;
  /** Form action; the OLR build posts to its JSON route instead of the server action. */
  action?: (form: FormData) => void | Promise<void>;
}) {
  const { state, latest } = page;
  if (state.mode === "day") {
    const presetHref = (p: Preset) =>
      hrefWith("/laporan", sp, { mode: "range", from: addDays(state.date, 1 - PRESETS[p]), to: state.date, preset: p }, latest);
    return (
      <Card
        title="Laporan periode"
        description={`Ringkas beberapa hari sekaligus, berakhir ${fmtDate(state.date, "d MMM yyyy")}. Rentang lain bisa dipilih di bilah atas.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PRESETS) as Preset[]).map((p) => (
              <ButtonLink key={p} href={presetHref(p)} variant="secondary" size="sm" icon={<CalendarRange aria-hidden className="size-4" />}>
                {PRESETS[p]} hari
              </ButtonLink>
            ))}
          </div>
        }
        className="[&>header]:mb-0"
      />
    );
  }

  const days = rangeDays(page.span);
  const empty = page.coverage.available === 0;
  return (
    <Card
      title={periodTitle(page.span)}
      description="Draf berisi isu teratas, media, tokoh, pernyataan dan arahan terakhir. Hari tanpa data tidak diisi."
      meta={fmtCoverage(page.coverage)}
    >
      <SectionLegend items={LEGEND} className="mb-3" />
      <CoverageStrip days={days} editions={editions} />
      <form action={action} className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {Object.entries(rangeParams(state, latest)).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <SubmitButton icon={<FilePlus2 aria-hidden className="size-4" />} disabled={empty}>
          Buat laporan periode
        </SubmitButton>
        {empty && <p className="text-sm text-fg-muted">Tidak ada edisi dalam periode ini; pilih rentang lain di bilah atas.</p>}
      </form>
    </Card>
  );
}
