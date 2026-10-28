"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Check, Clock, FileBarChart2, Landmark, Newspaper, Search, Sparkles, X, type LucideIcon } from "lucide-react";
import { Button, Chip, SectionPanel, Spinner, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { generateReportAction } from "@/lib/reports/generate-actions";
import { GENERATE, isActive, PUBLICATION, specOf, TOPIC_MAX, type GenerateKind, type JobStatus } from "@/lib/reports/generate";
import { activeDuplicate, queuedMessage, topicError } from "@/lib/reports/job-view";
import type { ReportJob } from "@/lib/queries/report-jobs";
import { useReportActions } from "./ReportActions";

const ICON: Record<GenerateKind, LucideIcon> = { daily_lite: FileBarChart2, media_v2: Newspaper, pejabat: Landmark, topik: Search };
const POLL_MS = 2000;

const fieldCls =
  "h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 text-sm text-fg placeholder:text-fg-subtle hover:border-accent-line focus-visible:border-accent aria-invalid:border-negative";

const day = (d: string | Date) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

/**
 * The "masuk antrean" toast waits until the new job is the selected one (the action redirected to ?laporan=<id>),
 * so a refused request (?galat=) never claims success. Module state: it survives the soft navigation in both builds.
 */
let queued: { kind: GenerateKind; date: string; at: number } | null = null;
export const markQueued = (kind: GenerateKind, date: string) => {
  queued = { kind, date, at: Date.now() };
};

function JobChip({ status, publication }: { status: JobStatus; publication: ReportJob["publication"] }) {
  if (status === "failed")
    return (
      <Chip tone="negative" icon={<X aria-hidden />}>
        Gagal
      </Chip>
    );
  if (isActive(status))
    return (
      <Chip tone="accent" icon={<Spinner />}>
        {status === "queued" ? "Antre" : "Dibuat"}
      </Chip>
    );
  const p = PUBLICATION[publication];
  return (
    <Chip tone={p.tone} icon={<Check aria-hidden />} title={`Selesai · ${p.label}`}>
      {p.short}
    </Chip>
  );
}

/** One Riwayat row. A running job that is not the one in Pratinjau polls its own state, then reloads the list once. */
function JobRow({ job, selected, userId, now }: { job: ReportJob; selected: boolean; userId: string; now: Date }) {
  const { jobState, refresh } = useReportActions();
  // The polled status, valid while the page data still says what it said when polling began.
  const [polled, setPolled] = useState<{ from: JobStatus; to: JobStatus } | null>(null);
  const status = polled && polled.from === job.status ? polled.to : job.status;

  useEffect(() => {
    if (selected || !isActive(status)) return;
    const t = setTimeout(async () => {
      const next = await jobState(job.id).catch(() => null);
      if (!next) return;
      setPolled({ from: job.status, to: next.status });
      if (!isActive(next.status)) refresh();
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [selected, status, polled, job.id, job.status, jobState, refresh]);

  return (
    <Link
      href={`/laporan?d=${job.editionDate}&laporan=${job.id}#generate`}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 rounded-[var(--radius-md)] border px-2 py-2 transition-colors duration-[var(--dur-fast)]",
        selected ? "border-accent-line bg-accent-soft" : "border-transparent hover:bg-sunken",
      )}
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-fg">
          {specOf(job.kind).label}
          {job.params.request ? ` · ${job.params.request}` : ""}
        </span>
        {/* two fixed lines, so every row has the same shape whatever the chip's width */}
        <span className="meta block">Edisi {fmtDate(job.editionDate)}</span>
        <span className="meta block" title={fmtDateTime(job.createdAt)} suppressHydrationWarning>
          Dibuat {fmtRelative(job.createdAt, now)}
          {job.requestedBy !== userId ? ` · ${job.requesterName}` : ""}
        </span>
      </span>
      <JobChip status={selected ? job.status : status} publication={job.publication} />
    </Link>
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
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [sending, setSending] = useState<GenerateKind | null>(null);
  const [confirm, setConfirm] = useState<{ kind: GenerateKind; form: FormData } | null>(null);
  const [topicErr, setTopicErr] = useState<string | null>(null);
  const topicInput = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(() => new Date());

  // "Dibuat 2 menit lalu" stays true while the page is open.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  // The queued toast, once the new job is open in Pratinjau (see markQueued).
  useEffect(() => {
    const q = queued;
    const j = jobs.find((x) => x.id === selected);
    if (!q || !j || j.kind !== q.kind || day(j.editionDate) !== q.date || !isActive(j.status)) return;
    queued = null;
    if (Date.now() - q.at < 60_000) toast(queuedMessage(q.kind, q.date), "success");
  }, [jobs, selected, toast]);

  const send = (kind: GenerateKind, form: FormData) => {
    setConfirm(null);
    setSending(kind);
    markQueued(kind, String(form.get("d")));
    start(async () => {
      await action(form);
    });
  };

  const onSubmit = (kind: GenerateKind) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || !date) return;
    const form = new FormData(e.currentTarget);
    if (kind === "topik") {
      const err = topicError(String(form.get("topik") ?? ""));
      setTopicErr(err);
      if (err) return topicInput.current?.focus();
    }
    const dup = activeDuplicate(jobs, {
      kind,
      date,
      issue: form.get("isu")?.toString(),
      request: form.get("topik")?.toString(),
      userId,
    });
    if (dup) return setConfirm({ kind, form });
    send(kind, form);
  };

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
            const busy = pending && sending === g.kind;
            return (
              <li key={g.kind} className="rounded-[var(--radius-md)] px-2 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken">
                {/* One shape per row: title + description left, the action in a fixed slot right (aligned with the title),
                    the row's input underneath. A report whose template is still coming shows no input. */}
                <form
                  onSubmit={onSubmit(g.kind)}
                  noValidate
                  aria-busy={busy || undefined}
                  className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-3 gap-y-2.5 sm:grid-cols-[18px_minmax(0,1fr)_auto]"
                >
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
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        loading={busy}
                        disabled={pending}
                        icon={<Sparkles aria-hidden />}
                        className="w-32 justify-center"
                      >
                        {busy ? "Mengirim…" : "Generate"}
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled icon={<Clock aria-hidden />} className="w-32 justify-center" title="Template laporan ini sedang dibuat">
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
                            ref={topicInput}
                            id={`gen-${g.kind}`}
                            name="topik"
                            maxLength={TOPIC_MAX}
                            aria-invalid={topicErr ? true : undefined}
                            aria-describedby={topicErr ? `gen-${g.kind}-err` : undefined}
                            onChange={() => topicErr && setTopicErr(null)}
                            placeholder="mis. reaksi publik soal harga cabai pekan ini"
                            className={fieldCls}
                          />
                          {topicErr && (
                            <p id={`gen-${g.kind}-err`} role="alert" className="mt-1.5 text-sm font-semibold text-negative-fg">
                              {topicErr}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {confirm?.kind === g.kind && (
                    <div
                      role="alert"
                      className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-md)] border border-gold bg-gold-soft px-3 py-2 sm:col-span-2"
                    >
                      <p className="flex-1 text-sm font-semibold text-fg">Laporan ini sedang dibuat. Buat lagi?</p>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                          Batal
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => send(confirm.kind, confirm.form)}>
                          Buat lagi
                        </Button>
                      </div>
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
              <JobRow job={j} selected={j.id === selected} userId={userId} now={now} />
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}
