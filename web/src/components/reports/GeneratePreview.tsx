"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { BadgeCheck, Check, CheckCircle2, ClipboardCopy, Download, FileText, RotateCcw, Send, X } from "lucide-react";
import { Button, Chip, Dialog, EmptyState, Spinner, buttonClass, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import type { JobState } from "@/lib/reports/job-ops";
import { generateReportAction } from "@/lib/reports/generate-actions";
import { isActive, PUBLICATION, type GenerateKind, type Publication } from "@/lib/reports/generate";
import { failureText, fmtElapsed, jobView } from "@/lib/reports/job-view";
import { fmtSize } from "@/lib/reports/daily";
import { markQueued } from "./GenerateReports";
import { useReportActions } from "./ReportActions";

const POLL_MS = 2000;
/** Width of one report page in CSS px (A4 297mm / 210mm at 96 dpi); the preview scales that to the panel. */
const PAGE_W: Record<GenerateKind, number> = { daily_lite: 1123, media_v2: 794, pejabat: 1280, topik: 794 };

export interface PreviewJob extends JobState {
  id: number;
  kind: GenerateKind;
  editionDate: string;
  params: { issue?: string; request?: string };
  /** ISO; the elapsed clock counts from it. */
  createdAt: string;
  title: string;
  filename: string | null;
  sizeBytes: number | null;
  summary: string | null;
  sample: boolean;
  narrativeSource: "llm" | "template" | null;
  publication: Publication;
  canSubmit: boolean;
  canReview: boolean;
}

/** Progress while the worker builds (polled every 2 s), then the report itself with its actions. */
export function GeneratePreview({ job, action = generateReportAction }: { job: PreviewJob | null; action?: (form: FormData) => void | Promise<void> }) {
  if (!job) {
    return (
      <EmptyState
        icon={<FileText aria-hidden />}
        title="Belum ada laporan dipilih"
        description="Pilih jenis laporan di kiri lalu Generate, atau buka laporan dari Riwayat. Laporan tampil di sini, halaman demi halaman."
      />
    );
  }
  return <Live key={job.id} job={job} action={action} />;
}

function Live({ job, action }: { job: PreviewJob; action: (form: FormData) => void | Promise<void> }) {
  const { jobState, refresh } = useReportActions();
  const { toast } = useToast();
  // Only the polled fields: the rest (publication, actions) must come fresh from the page after refresh().
  const [state, setState] = useState<JobState>({ status: job.status, stage: job.stage, progress: job.progress, error: job.error });
  const [retrying, startRetry] = useTransition();

  useEffect(() => {
    if (!isActive(state.status)) return;
    const t = setTimeout(async () => {
      const next = await jobState(job.id).catch(() => undefined);
      if (next === undefined) return setState((s) => ({ ...s })); // a dropped request: keep polling
      if (next === null) return; // gone or no longer ours
      setState(next);
      if (isActive(next.status)) return;
      if (next.status === "done") toast("Laporan siap", "success");
      else toast("Laporan gagal dibuat", "error");
      refresh(); // the finished row brings its file name, size and summary
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [state, job.id, jobState, refresh, toast]);

  if (isActive(state.status)) return <Progress title={job.title} state={state} createdAt={job.createdAt} />;
  if (state.status === "failed") {
    const retry = () => {
      const form = new FormData();
      form.set("jenis", job.kind);
      form.set("d", job.editionDate);
      if (job.params.issue) form.set("isu", job.params.issue);
      if (job.params.request) form.set("topik", job.params.request);
      markQueued(job.kind, job.editionDate);
      startRetry(async () => {
        await action(form);
      });
    };
    return (
      <EmptyState
        tone="error"
        title="Laporan gagal dibuat"
        description={failureText(state.error)}
        action={
          <Button size="sm" variant="secondary" loading={retrying} icon={<RotateCcw aria-hidden />} onClick={retry}>
            {retrying ? "Mengirim…" : "Coba lagi"}
          </Button>
        }
      />
    );
  }
  return <Done job={{ ...job, ...state }} />;
}

/** Seconds since `from`, ticking once a second. */
function useElapsed(from: string): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (now - new Date(from).getTime()) / 1000;
}

function Progress({ title, state, createdAt }: { title: string; state: JobState; createdAt: string }) {
  const v = jobView(state);
  const elapsed = fmtElapsed(useElapsed(createdAt));
  const queued = state.status === "queued";
  return (
    <div className="space-y-5 py-2">
      <div className="flex items-start gap-4">
        <Spinner className="mt-0.5 size-9 shrink-0 text-accent-fg" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-md font-extrabold text-fg">{title}</h3>
          {/* Announce stage changes only, not the ticking clock. */}
          <p className="mt-0.5 text-sm font-semibold text-fg" aria-live="polite">
            {v.headline}
          </p>
          <p className="meta mt-1">
            <span className="num" suppressHydrationWarning>
              {elapsed}
            </span>{" "}
            berjalan · {queued ? "Biasanya mulai dalam beberapa detik" : "estimasi ±2–3 menit"}
          </p>
        </div>
        {!queued && <span className="num text-lg font-bold text-fg">{fmtNumber(v.progress)}%</span>}
      </div>
      <div
        role="progressbar"
        aria-label={`Membuat ${title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v.progress}
        aria-valuetext={v.headline}
        className="h-2 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className="h-full origin-left rounded-full bg-accent transition-transform duration-[var(--dur-slow)] ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${v.progress / 100})` }}
        />
      </div>
      <ol className="grid gap-2 sm:grid-cols-4">
        {v.steps.map((s, i) => (
          <li
            key={s.label}
            aria-current={s.state === "active" ? "step" : undefined}
            className={cn(
              "relative isolate flex items-center gap-2 overflow-hidden rounded-[var(--radius-md)] border px-2.5 py-2 text-sm",
              s.state === "active" ? "border-accent-line font-semibold text-fg" : "border-line",
              s.state === "done" ? "text-fg-muted" : s.state === "todo" && "text-fg-subtle",
            )}
          >
            {s.state === "active" && (
              <span aria-hidden className="absolute inset-0 -z-10 animate-[soft-pulse_1.6s_var(--ease-in-out)_infinite] bg-accent-soft" />
            )}
            {s.state === "done" ? (
              <Check aria-hidden className="size-4 shrink-0 text-positive-fg" />
            ) : s.state === "active" ? (
              <Spinner className="shrink-0 text-accent-fg" />
            ) : (
              <span aria-hidden className="num w-4 shrink-0 text-center">
                {i + 1}
              </span>
            )}
            {s.label}
            <span className="sr-only">{s.state === "done" ? " (selesai)" : s.state === "active" ? " (sedang berjalan)" : ""}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-fg-subtle">Narasi ditulis ulang oleh AI dari data edisi. Halaman ini boleh ditinggal; laporan tetap dibuat.</p>
    </div>
  );
}

const ACTIONS = {
  submit: {
    button: "Terbitkan",
    icon: <Send aria-hidden />,
    title: "Ajukan untuk terbit?",
    description: "Laporan dikirim ke Admin untuk disetujui. Setelah disetujui, semua peran termasuk Viewer bisa membuka dan mengunduhnya.",
    confirm: "Ajukan",
    danger: false,
    run: "submitJob",
    done: "Laporan diajukan untuk terbit.",
  },
  publish: {
    button: "Setujui & terbitkan",
    icon: <BadgeCheck aria-hidden />,
    title: "Terbitkan laporan ini?",
    description: "Semua peran, termasuk Viewer, bisa membuka dan mengunduhnya.",
    confirm: "Terbitkan",
    danger: false,
    run: "publishJob",
    done: "Laporan terbit.",
  },
  reject: {
    button: "Tolak",
    icon: <X aria-hidden />,
    title: "Tolak laporan ini?",
    description: "Laporan kembali ke pembuatnya; ia bisa mengajukannya lagi.",
    confirm: "Tolak",
    danger: true,
    run: "rejectJob",
    done: "Laporan ditolak.",
  },
} satisfies Record<string, { run: "submitJob" | "publishJob" | "rejectJob" } & Record<string, unknown>>;

function Done({ job }: { job: PreviewJob }) {
  const ops = useReportActions();
  const { toast } = useToast();
  const [open, setOpen] = useState<keyof typeof ACTIONS | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const a = open ? ACTIONS[open] : null;
  const pub = PUBLICATION[job.publication];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(job.summary ?? "");
      toast("Ringkasan WA disalin.", "success");
    } catch {
      toast("Tidak bisa menyalin. Pilih teks ringkasan lalu salin manual.", "error");
    }
  };
  const run = () =>
    a &&
    start(async () => {
      const res = await ops[a.run](job.id);
      if (!res.ok) return setError(res.error);
      setOpen(null);
      toast(a.done, "success");
      ops.refresh();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-positive-fg">
            <CheckCircle2 aria-hidden className="size-4" />
            Laporan siap
          </p>
          <h3 className="mt-0.5 font-display text-md font-extrabold text-fg">{job.title}</h3>
          <p className="meta mt-0.5">
            {job.filename} · {job.sizeBytes ? fmtSize(job.sizeBytes) : "—"} · narasi {job.narrativeSource === "llm" ? "AI" : "templat"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Chip tone={pub.tone} dot>
              {pub.label}
            </Chip>
            {job.sample && (
              <Chip tone="gold" title="Builder data untuk laporan ini belum ada; isi diambil dari laporan rujukan (pengembangan saja).">
                Data contoh
              </Chip>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/laporan/generate/pdf?job=${job.id}`} className={buttonClass("secondary", "sm")}>
            <Download aria-hidden />
            Unduh PDF
          </a>
          {job.summary && (
            <Button size="sm" variant="secondary" icon={<ClipboardCopy aria-hidden />} onClick={copy}>
              Salin ringkasan WA
            </Button>
          )}
          {job.canSubmit && (
            <Button size="sm" icon={ACTIONS.submit.icon} onClick={() => setOpen("submit")}>
              Terbitkan
            </Button>
          )}
          {job.canReview && (
            <>
              <Button size="sm" variant="ghost" icon={ACTIONS.reject.icon} onClick={() => setOpen("reject")}>
                Tolak
              </Button>
              <Button size="sm" icon={ACTIONS.publish.icon} onClick={() => setOpen("publish")}>
                Setujui &amp; terbitkan
              </Button>
            </>
          )}
        </div>
      </div>
      <ReportFrame id={job.id} kind={job.kind} title={job.title} />
      <Dialog
        open={a !== null}
        onClose={() => {
          setOpen(null);
          setError(null);
        }}
        title={a?.title ?? ""}
        description={a?.description}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(null)}>
              Batal
            </Button>
            <Button variant={a?.danger ? "danger" : "primary"} loading={pending} onClick={run}>
              {a?.confirm}
            </Button>
          </>
        }
      >
        {error && (
          <p role="alert" className="text-sm font-semibold text-negative-fg">
            {error}
          </p>
        )}
      </Dialog>
    </div>
  );
}

/**
 * The stored report page in a sandboxed iframe (no scripts, its own strict CSP), laid out at the report's real page
 * width and scaled to the panel so every page reads as printed. Scrolls inside its own frame.
 */
function ReportFrame({ id, kind, title }: { id: number; kind: GenerateKind; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const pageW = PAGE_W[kind];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / pageW)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageW]);

  const height = 640; // visible frame height in panel px
  return (
    <div ref={box} className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-sunken" style={{ height }}>
      <iframe
        src={`/api/laporan/generate/html?job=${id}`}
        title={`Pratinjau ${title}`}
        sandbox=""
        loading="lazy"
        className="origin-top-left border-0 bg-white"
        style={{ width: pageW, height: height / scale, transform: `scale(${scale})` }}
      />
    </div>
  );
}
