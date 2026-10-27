import type { ChipTone } from "@/components/ui";
import { can, type Role } from "@/lib/auth/capabilities";

/**
 * "Generate laporan" (Laporan v2): on-demand reports in the format of the client's reference PDFs, queued in
 * report_jobs (migration 022) and built by the pipeline worker (pipeline/bakom_pipeline/reports/worker.py). Pure rules
 * shared by /laporan, the server actions and the download routes.
 */

export const GENERATE_KINDS = ["daily_lite", "media_v2", "pejabat", "topik"] as const;
export type GenerateKind = (typeof GENERATE_KINDS)[number];
export type JobStatus = "queued" | "running" | "done" | "failed";
export type JobStage = "data" | "narasi" | "html" | "pdf";
export type Publication = "private" | "in_review" | "published" | "rejected";

export interface GenerateSpec {
  kind: GenerateKind;
  label: string;
  format: string;
  description: string;
  /** The worker can build it (its templates exist); the others show as coming. */
  ready: boolean;
  input?: "issue" | "topic";
}

export const GENERATE: readonly GenerateSpec[] = [
  {
    kind: "daily_lite",
    label: "Daily Brief Lite",
    format: "18 hal · lanskap",
    description: "Ringkasan pimpinan, peta Viral Meter, kuadran reaksi publik, sentimen Presiden dan Bakom, tabel isu, 8 isu kritis dengan arahan.",
    ready: true,
  },
  {
    kind: "media_v2",
    label: "Media Summary",
    format: "31 hal · potret",
    description: "Skor isu, berita kunci, linimasa 7 hari, peta tokoh 3 bulan, kanal media, percakapan media sosial, rekomendasi.",
    ready: false,
  },
  {
    kind: "pejabat",
    label: "Peta Pernyataan Pejabat",
    format: "24 hal · 16:9",
    description: "Satu isu: pernyataan pejabat satu per satu, reaksi publik per pejabat, angka resmi terbaru, arahan per pejabat.",
    ready: false,
    input: "issue",
  },
  {
    kind: "topik",
    label: "Analisis Topik",
    format: "9–13 hal · potret",
    description: "Topik apa pun yang Anda tulis: kronologi, aktor, angka kunci, reaksi publik, temuan dan rekomendasi.",
    ready: false,
    input: "topic",
  },
];

export const specOf = (kind: GenerateKind) => GENERATE.find((g) => g.kind === kind)!;
export const isGenerateKind = (v: unknown): v is GenerateKind => (GENERATE_KINDS as readonly unknown[]).includes(v);

/** The progress bar's steps, in order, with the share of the bar each one ends at (worker STAGES). */
export const STAGES: readonly { stage: JobStage; label: string; until: number }[] = [
  { stage: "data", label: "Mengambil data edisi", until: 20 },
  { stage: "narasi", label: "Menulis narasi", until: 70 },
  { stage: "html", label: "Menyusun halaman", until: 85 },
  { stage: "pdf", label: "Membuat PDF", until: 100 },
];

/** label = the preview; short = the narrow Riwayat list. */
export const PUBLICATION: Record<Publication, { tone: ChipTone; label: string; short: string }> = {
  private: { tone: "neutral", label: "Privat", short: "Privat" },
  in_review: { tone: "gold", label: "Menunggu persetujuan", short: "Diajukan" },
  published: { tone: "positive", label: "Terbit", short: "Terbit" },
  rejected: { tone: "negative", label: "Ditolak", short: "Ditolak" },
};

export const TOPIC_MIN = 3;
export const TOPIC_MAX = 200;

export interface JobAccess {
  requestedBy: string;
  status: JobStatus;
  publication: Publication;
}

type Viewer = { id: string; role: Role };

/** A reviewer may publish or reject someone else's submitted report (four eyes: never their own). */
export const canReviewJob = (user: Viewer, job: JobAccess) =>
  job.publication === "in_review" && job.requestedBy !== user.id && can(user, "setujui_terbitkan_laporan");

/** Private to the requester until Terbitkan; reviewers see submitted ones; every role sees published ones. */
export function canSeeJob(user: Viewer, job: JobAccess): boolean {
  if (job.requestedBy === user.id) return true;
  if (job.publication === "published") return can(user, "unduh_pdf");
  return canReviewJob(user, job);
}

/** Terbitkan = send a finished report for approval (again after a rejection). */
export const canSubmitJob = (user: Viewer, job: JobAccess) =>
  job.requestedBy === user.id && job.status === "done" && (job.publication === "private" || job.publication === "rejected");

export const isActive = (s: JobStatus) => s === "queued" || s === "running";
