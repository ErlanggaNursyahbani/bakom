import Link from "next/link";
import { Clock, FileBarChart2, Landmark, Newspaper, Search, Sparkles, type LucideIcon } from "lucide-react";
import { Button, Chip, SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateTime, fmtNumber } from "@/lib/format";
import { generateReportAction } from "@/lib/reports/generate-actions";
import { GENERATE, PUBLICATION, specOf, TOPIC_MAX, TOPIC_MIN, type GenerateKind } from "@/lib/reports/generate";
import type { ReportJob } from "@/lib/queries/report-jobs";
import { SubmitButton } from "./SubmitButton";

const ICON: Record<GenerateKind, LucideIcon> = { daily_lite: FileBarChart2, media_v2: Newspaper, pejabat: Landmark, topik: Search };


const fieldCls =
  "h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 text-sm text-fg placeholder:text-fg-subtle hover:border-accent-line focus-visible:border-accent";

function JobChip({ job }: { job: ReportJob }) {
  if (job.status === "failed") return <Chip tone="negative" dot>Gagal</Chip>;
  if (job.status !== "done") return <Chip tone="accent" dot>Disusun</Chip>;
  const p = PUBLICATION[job.publication];
  return (
    <Chip tone={p.tone} dot title={p.label}>
      {p.short}
    </Chip>
  );
}

/**
 * "Generate laporan": the client's report formats (Daily Brief Lite, Media Summary, Peta Pernyataan Pejabat,
 * Analisis Topik) built by the worker from the selected edition, plus the reports this user may open. A report is
 * private to its requester until Terbitkan. `selected` = ?laporan=.
 */
export function GenerateReports({
  date,
  issues,
  jobs,
  selected,
  userId,
  drafter,
  action = generateReportAction,
}: {
  date: string | null;
  issues: { key: string; name: string; vm: number | null }[];
  jobs: ReportJob[];
  selected: number | null;
  userId: string;
  drafter: boolean;
  /** Form action; the OLR build posts to its JSON route instead of the server action. */
  action?: (form: FormData) => void | Promise<void>;
}) {
  return (
    <SectionPanel
      title="Generate laporan"
      description={
        drafter && date
          ? `Format laporan pimpinan dari data edisi ${fmtDate(date)}. Hanya Anda yang melihatnya sampai Anda menerbitkannya.`
          : "Laporan yang sudah terbit."
      }
    >
      {drafter && date && (
        <ol className="-mx-2 space-y-1">
          {GENERATE.map((g) => {
            const Icon = ICON[g.kind];
            return (
              <li key={g.kind} className="rounded-[var(--radius-md)] px-2 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken">
                {/* One shape per row: title + description left, the action in a fixed slot right (aligned with the title),
                    the row's input underneath. A report whose template is still coming shows no input. */}
                <form action={action} className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-3 gap-y-2.5 sm:grid-cols-[18px_minmax(0,1fr)_auto]">
                  <Icon aria-hidden className={cn("mt-0.5 size-[18px]", g.ready ? "text-accent-fg" : "text-fg-subtle")} />
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-baseline gap-x-2 font-display text-base font-extrabold text-fg">
                      {g.label}
                      <span className="meta">{g.format}</span>
                    </h3>
                    <p className="text-sm text-fg-muted">{g.description}</p>
                  </div>
                  <div className="col-start-2 sm:col-start-3 sm:row-start-1">
                    {g.ready ? (
                      <SubmitButton size="sm" variant="primary" icon={<Sparkles aria-hidden />} className="w-28 justify-center">
                        Generate
                      </SubmitButton>
                    ) : (
                      <Button size="sm" variant="secondary" disabled icon={<Clock aria-hidden />} className="w-28 justify-center" title="Template laporan ini sedang dibuat">
                        Segera
                      </Button>
                    )}
                  </div>
                  <input type="hidden" name="jenis" value={g.kind} />
                  <input type="hidden" name="d" value={date} />
                  {g.ready && g.input && (
                    <div className="col-start-2 sm:col-span-2">
                      {g.input === "issue" ? (
                        <>
                          <label htmlFor={`gen-${g.kind}`} className="sr-only">
                            Isu untuk {g.label}
                          </label>
                          <select id={`gen-${g.kind}`} name="isu" required disabled={issues.length === 0} className={fieldCls}>
                            {issues.map((i) => (
                              <option key={i.key} value={i.key}>
                                {i.name}
                                {i.vm !== null ? ` · VM ${fmtNumber(i.vm, { digits: 1 })}` : ""}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <>
                          <label htmlFor={`gen-${g.kind}`} className="sr-only">
                            Topik untuk {g.label}
                          </label>
                          <input
                            id={`gen-${g.kind}`}
                            name="topik"
                            required
                            minLength={TOPIC_MIN}
                            maxLength={TOPIC_MAX}
                            placeholder="mis. reaksi publik soal harga cabai pekan ini"
                            className={fieldCls}
                          />
                        </>
                      )}
                    </div>
                  )}
                </form>
              </li>
            );
          })}
        </ol>
      )}

      <h3 className="label-caps mt-5 mb-2">Riwayat</h3>
      {jobs.length === 0 ? (
        <p className="text-sm text-fg-subtle">Belum ada laporan.{drafter ? " Pilih jenis laporan di atas lalu Generate." : ""}</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {jobs.map((j) => (
            <li key={j.id}>
              <Link
                href={`/laporan?d=${j.editionDate}&laporan=${j.id}#generate`}
                aria-current={j.id === selected ? "true" : undefined}
                className={cn(
                  "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 rounded-[var(--radius-md)] border px-2 py-2 transition-colors duration-[var(--dur-fast)]",
                  j.id === selected ? "border-accent-line bg-accent-soft" : "border-transparent hover:bg-sunken",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-fg">
                    {specOf(j.kind).label}
                    {j.params.request ? ` · ${j.params.request}` : ""}
                  </span>
                  {/* two fixed lines, so every row has the same shape whatever the chip's width */}
                  <span className="meta block">Edisi {fmtDate(j.editionDate)}</span>
                  <span className="meta block">
                    Dibuat {fmtDateTime(j.createdAt)}
                    {j.requestedBy !== userId ? ` · ${j.requesterName}` : ""}
                  </span>
                </span>
                <JobChip job={j} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}
