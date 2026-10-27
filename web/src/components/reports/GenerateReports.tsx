import Link from "next/link";
import { FileBarChart2, Landmark, Newspaper, Search, Sparkles, type LucideIcon } from "lucide-react";
import { Chip, SectionPanel } from "@/components/ui";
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
  return <Chip tone={p.tone} dot>{p.label}</Chip>;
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
}: {
  date: string | null;
  issues: { key: string; name: string; vm: number | null }[];
  jobs: ReportJob[];
  selected: number | null;
  userId: string;
  drafter: boolean;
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
                <div className="flex items-start gap-3">
                  <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent-fg" />
                  <form action={generateReportAction} className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-2.5">
                    <div className="min-w-0 flex-[1_1_14rem]">
                      <h3 className="flex flex-wrap items-baseline gap-x-2 font-display text-base font-extrabold text-fg">
                        {g.label}
                        <span className="meta">{g.format}</span>
                      </h3>
                      <p className="text-sm text-fg-muted">{g.description}</p>
                    </div>
                    <input type="hidden" name="jenis" value={g.kind} />
                    <input type="hidden" name="d" value={date} />
                    {g.input && (
                      <div className="basis-full">
                        {g.input === "issue" ? (
                          <>
                            <label htmlFor={`gen-${g.kind}`} className="sr-only">
                              Isu untuk {g.label}
                            </label>
                            <select id={`gen-${g.kind}`} name="isu" required disabled={!g.ready || issues.length === 0} className={cn(fieldCls, "max-w-[20rem]")}>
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
                              disabled={!g.ready}
                              placeholder="mis. reaksi publik soal harga cabai pekan ini"
                              className={fieldCls}
                            />
                          </>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      {g.ready ? (
                        <SubmitButton size="sm" variant="primary" icon={<Sparkles aria-hidden />}>
                          Generate
                        </SubmitButton>
                      ) : (
                        <Chip tone="neutral" title="Template laporan ini sedang dibuat">
                          Segera
                        </Chip>
                      )}
                    </div>
                  </form>
                </div>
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
                  "flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[var(--radius-md)] border px-2 py-2 transition-colors duration-[var(--dur-fast)]",
                  j.id === selected ? "border-accent-line bg-accent-soft" : "border-transparent hover:bg-sunken",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-fg">
                    {specOf(j.kind).label}
                    {j.params.request ? ` · ${j.params.request}` : ""}
                  </span>
                  <span className="meta block">
                    Edisi {fmtDate(j.editionDate)} · {fmtDateTime(j.createdAt)}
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
