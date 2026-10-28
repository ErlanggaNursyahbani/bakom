// What the Generate laporan panel, Pratinjau and Riwayat show for a report job: pure, so both builds share it and
// it is unit-tested (job-view.test.ts). No server imports.

import { fmtDate } from "@/lib/format";
import { specOf, STAGES, TOPIC_MAX, TOPIC_MIN, type GenerateKind, type JobStage, type JobStatus } from "./generate";

export type StepState = "done" | "active" | "todo";

export interface JobView {
  status: JobStatus;
  /** 0-based index of the current stage while running; -1 otherwise. */
  stageIndex: number;
  /** "Sedang dibuat · Tahap 2 dari 4: Menulis narasi" / "Menunggu antrean…" / … */
  headline: string;
  steps: { label: string; state: StepState }[];
  progress: number;
}

export function jobView(s: { status: JobStatus; stage: JobStage | null; progress: number }): JobView {
  const running = s.status === "running";
  const found = STAGES.findIndex((x) => x.stage === (s.stage ?? "data"));
  const stageIndex = running ? Math.max(0, found) : -1;
  const steps = STAGES.map((x, i) => ({
    label: x.label,
    state: (s.status === "done" || (running && i < stageIndex) ? "done" : running && i === stageIndex ? "active" : "todo") as StepState,
  }));
  const headline =
    s.status === "queued"
      ? "Menunggu antrean…"
      : running
        ? `Sedang dibuat · Tahap ${stageIndex + 1} dari ${STAGES.length}: ${STAGES[stageIndex].label}`
        : s.status === "done"
          ? "Laporan siap"
          : "Laporan gagal dibuat";
  const progress = s.status === "done" ? 100 : Math.min(100, Math.max(0, Math.round(s.progress)));
  return { status: s.status, stageIndex, headline, steps, progress };
}

/** Seconds as "0:12", "2:05", "1:02:03". Negative (clock skew) reads as 0. */
export function fmtElapsed(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** The worker's error (often "ValueError: …" in English) as a plain Indonesian sentence for the user. */
export function failureText(error: string | null): string {
  const e = (error ?? "").trim();
  if (!e) return "Laporan gagal dibuat karena galat yang tidak diketahui. Coba lagi; bila gagal lagi, hubungi admin.";
  if (/belum tersedia|builder belum ada/i.test(e)) return "Laporan ini belum bisa dibuat dari data edisi tersebut. Pilih edisi lain atau hubungi admin.";
  if (/timeout|timed out/i.test(e)) return "Penyusunan laporan terlalu lama dan dihentikan. Coba lagi beberapa saat lagi.";
  if (/operationalerror|connection|psycopg|could not connect/i.test(e)) return "Koneksi ke basis data terputus saat menyusun laporan. Coba lagi.";
  if (/rate.?limit|overloaded|anthropic|openai|api/i.test(e)) return "Layanan AI penulis narasi sedang sibuk. Coba lagi dalam beberapa menit.";
  // Already a sentence for people (the worker's own Indonesian messages): show as is.
  if (!/^[A-Za-z_.]+(Error|Exception)\b/.test(e)) return e;
  return "Laporan gagal dibuat karena galat teknis. Coba lagi; bila gagal lagi, hubungi admin.";
}

/** Inline validation for the Analisis Topik request; null = fine. */
export function topicError(v: string): string | null {
  const n = v.trim().length;
  if (n === 0) return "Tulis topik yang ingin dianalisis.";
  if (n < TOPIC_MIN) return `Topik terlalu pendek: minimal ${TOPIC_MIN} karakter.`;
  if (n > TOPIC_MAX) return `Topik terlalu panjang: maksimal ${TOPIC_MAX} karakter.`;
  return null;
}

/** "Daily Brief Lite 28 Okt masuk antrean" */
export const queuedMessage = (kind: GenerateKind, date: string) => `${specOf(kind).label} ${fmtDate(date, "d MMM")} masuk antrean`;

export interface JobKey {
  kind: GenerateKind;
  editionDate: string | Date;
  params: { issue?: string; request?: string };
  status: JobStatus;
  requestedBy: string;
}

/** The same report (kind, edition, issue/topic) this user already has queued or running, if any. */
export function activeDuplicate<T extends JobKey>(
  jobs: readonly T[],
  want: { kind: GenerateKind; date: string; issue?: string; request?: string; userId: string },
): T | undefined {
  const day = (d: string | Date) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));
  const norm = (v?: string) => (v ?? "").trim().toLowerCase();
  return jobs.find(
    (j) =>
      (j.status === "queued" || j.status === "running") &&
      j.requestedBy === want.userId &&
      j.kind === want.kind &&
      day(j.editionDate) === want.date &&
      norm(j.params.issue) === norm(want.issue) &&
      norm(j.params.request) === norm(want.request),
  );
}
