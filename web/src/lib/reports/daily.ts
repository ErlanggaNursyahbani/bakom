import { can, canDownloadBrief, type Role } from "@/lib/auth/capabilities";
import { fmtNumber } from "@/lib/format";

/**
 * Daily PDF reports built by the pipeline (generated_reports, migration 021): pure rules shared by /laporan,
 * the Overview button and the download routes.
 */

export const DAILY_KINDS = ["daily", "media", "mbg"] as const;
export type DailyKind = (typeof DAILY_KINDS)[number];
export type DailyStatus = "draft" | "published" | "rejected";

export const DAILY_LABEL: Record<DailyKind, string> = {
  daily: "Daily Brief",
  media: "Media Summary",
  mbg: "Media Summary MBG/BGN",
};

export const isDailyKind = (v: string): v is DailyKind => (DAILY_KINDS as readonly string[]).includes(v);

/** Who sees (and downloads) a report of this status: unduh_pdf's rule, so a Viewer sees published ones only. */
export const canSeeDaily = (user: { role: Role }, status: DailyStatus) => canDownloadBrief(user, status);

/** Statuses to list for this user (the SQL filter behind canSeeDaily). */
export const visibleStatuses = (user: { role: Role }): DailyStatus[] =>
  (["draft", "published", "rejected"] as const).filter((s) => canSeeDaily(user, s));

/** Publish or reject a draft: the brief approval capability (Super Admin, Admin). */
export const canReviewDaily = (user: { role: Role }) => can(user, "setujui_terbitkan_laporan");

/** Tarik (unpublish) an auto-published report back to a draft: Analyst and up (ajukan_laporan). */
export const canWithdrawDaily = (user: { role: Role }) => can(user, "ajukan_laporan");

export interface DailyItem {
  id: number;
  kind: DailyKind;
  editionDate: string;
  status: DailyStatus;
  filename: string;
  sizeBytes: number;
  narrativeSource: "llm" | "template";
  createdAt: Date;
  publishedAt: Date | null;
}

export interface DailyDay {
  date: string;
  reports: Partial<Record<DailyKind, DailyItem>>;
}

/** Rows (any order) → one entry per edition date, newest first. */
export function groupByDate(rows: DailyItem[]): DailyDay[] {
  const days = new Map<string, DailyDay>();
  for (const r of rows) {
    const day = days.get(r.editionDate) ?? { date: r.editionDate, reports: {} };
    days.set(r.editionDate, {
      ...day,
      reports: { ...day.reports, [r.kind]: r },
    });
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export const dailyHref = (kind: DailyKind, date: string) => `/api/laporan/harian/pdf?jenis=${kind}&tanggal=${date}`;

/** "850 KB" / "1,2 MB" (id-ID). */
export function fmtSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${fmtNumber(Math.max(1, Math.round(bytes / 1024)))} KB`
    : `${fmtNumber(bytes / (1024 * 1024), { digits: 1 })} MB`;
}

/** Content-Disposition for a stored filename (the DB check already limits it to [A-Za-z0-9_.-]). */
export const attachment = (filename: string) => `attachment; filename="${filename.replace(/[^A-Za-z0-9_.-]/g, "_")}"`;
