"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Check, ClipboardCopy, Download, FileText, Send, X } from "lucide-react";
import { Button, Chip, Dialog, EmptyState, Spinner, buttonClass, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import {
  publishReportJobAction,
  rejectReportJobAction,
  reportJobStateAction,
  submitReportJobAction,
  type JobActionResult,
  type JobState,
} from "@/lib/reports/generate-actions";
import { isActive, PUBLICATION, STAGES, type GenerateKind, type Publication } from "@/lib/reports/generate";
import { fmtSize } from "@/lib/reports/daily";

const POLL_MS = 1500;
/** Width of one report page in CSS px (A4 297mm / 210mm at 96 dpi); the preview scales that to the panel. */
const PAGE_W: Record<GenerateKind, number> = { daily_lite: 1123, media_v2: 794, pejabat: 1280, topik: 794 };

export interface PreviewJob extends JobState {
  id: number;
  kind: GenerateKind;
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

/** Progress while the worker builds (polled), then the report itself with its actions. */
export function GeneratePreview({ job }: { job: PreviewJob | null }) {
  if (!job) {
    return (
      <EmptyState
        icon={<FileText aria-hidden />}
        title="Belum ada laporan dipilih"
        description="Pilih jenis laporan di kiri lalu Generate, atau buka laporan dari Riwayat. Laporan tampil di sini, halaman demi halaman."
      />
    );
  }
  return <Live key={job.id} job={job} />;
}

function Live({ job }: { job: PreviewJob }) {
  const router = useRouter();
  // Only the polled fields: the rest (publication, actions) must come fresh from the page after router.refresh().
  const [state, setState] = useState<JobState>({ status: job.status, stage: job.stage, progress: job.progress, error: job.error });

  useEffect(() => {
    if (!isActive(state.status)) return;
    const t = setTimeout(async () => {
      const next = await reportJobStateAction(job.id);
      if (!next) return;
      setState(next);
      if (!isActive(next.status)) router.refresh(); // the finished row brings its file name, size and summary
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [state, job.id, router]);

  if (isActive(state.status)) return <Progress title={job.title} state={state} />;
  if (state.status === "failed")
    return (
      <EmptyState
        tone="error"
        title="Laporan gagal disusun"
        description={state.error ?? "Coba Generate sekali lagi. Bila gagal lagi, hubungi admin."}
      />
    );
  return <Done job={{ ...job, ...state }} />;
}

function Progress({ title, state }: { title: string; state: JobState }) {
  const current = STAGES.findIndex((s) => s.stage === (state.stage ?? "data"));
  return (
    <div className="space-y-5 py-2" aria-live="polite">
      <div>
        <p className="eyebrow">{state.status === "queued" ? "Menunggu antrean" : "Sedang disusun"}</p>
        <h3 className="mt-1 font-display text-md font-extrabold text-fg">{title}</h3>
      </div>
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-fg-muted">{state.status === "queued" ? "Menunggu worker laporan…" : STAGES[current].label}</span>
          <span className="num text-fg">{fmtNumber(state.progress)}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={`Menyusun ${title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.progress}
          className="mt-2 h-2 overflow-hidden rounded-full bg-sunken"
        >
          <div
            className="h-full origin-left rounded-full bg-accent transition-transform duration-[var(--dur-slow)] ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${state.progress / 100})` }}
          />
        </div>
      </div>
      <ol className="grid gap-2 sm:grid-cols-4">
        {STAGES.map((s, i) => {
          const done = state.status === "running" && i < current;
          const now = state.status === "running" && i === current;
          return (
            <li
              key={s.stage}
              aria-current={now ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 text-sm",
                now ? "border-accent-line bg-accent-soft text-fg" : "border-line text-fg-subtle",
                done && "text-fg-muted",
              )}
            >
              {done ? <Check aria-hidden className="size-4 text-positive-fg" /> : now ? <Spinner className="text-accent-fg" /> : <span aria-hidden className="num w-4 text-center">{i + 1}</span>}
              {s.label}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-fg-subtle">Narasi ditulis ulang oleh AI dari data edisi; biasanya selesai dalam 1–3 menit. Halaman ini boleh ditinggal.</p>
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
    run: submitReportJobAction,
    done: "Laporan diajukan untuk terbit.",
  },
  publish: {
    button: "Setujui & terbitkan",
    icon: <BadgeCheck aria-hidden />,
    title: "Terbitkan laporan ini?",
    description: "Semua peran, termasuk Viewer, bisa membuka dan mengunduhnya.",
    confirm: "Terbitkan",
    danger: false,
    run: publishReportJobAction,
    done: "Laporan terbit.",
  },
  reject: {
    button: "Tolak",
    icon: <X aria-hidden />,
    title: "Tolak laporan ini?",
    description: "Laporan kembali ke pembuatnya; ia bisa mengajukannya lagi.",
    confirm: "Tolak",
    danger: true,
    run: rejectReportJobAction,
    done: "Laporan ditolak.",
  },
} satisfies Record<string, { run: (id: number) => Promise<JobActionResult> } & Record<string, unknown>>;

function Done({ job }: { job: PreviewJob }) {
  const router = useRouter();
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
      const res = await a.run(job.id);
      if (!res.ok) return setError(res.error);
      setOpen(null);
      toast(a.done, "success");
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-md font-extrabold text-fg">{job.title}</h3>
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
