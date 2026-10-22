import { fmtDate, toWibDate } from "./format";

/** Notification centre: shared types and display helpers (client + server). */

export const NOTIFICATION_TYPES = ["isu", "laporan", "sistem", "akun"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const TYPE_LABEL: Record<NotificationType, string> = {
  isu: "Isu",
  laporan: "Laporan",
  sistem: "Sistem",
  akun: "Akun",
};

export function parseType(v: string | null | undefined): NotificationType | null {
  return NOTIFICATION_TYPES.includes(v as NotificationType) ? (v as NotificationType) : null;
}

/** As sent by GET /api/notifications (dates as ISO strings). */
export interface NotificationItem {
  id: number;
  type: NotificationType;
  title: string;
  body: string | null;
  context: string | null;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationFeed {
  items: NotificationItem[];
  /** All unread rows of the user, regardless of the filter (drives the bell dot). */
  unread: number;
}

/** Only same-origin app paths are followed ("/isu/…"), never "//host", "/\\host" or "javascript:". */
export function safeLink(link: string | null): string | null {
  return link && /^\/(?![/\\])/.test(link) ? link : null;
}

/** "Baru saja" · "5 menit lalu" · "3 jam lalu" · "22 Okt" · "22 Okt 2025" (WIB). */
export function relTime(at: Date | string, now: Date = new Date()): string {
  const d = typeof at === "string" ? new Date(at) : at;
  const min = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (min < 1) return "Baru saja";
  if (min < 60) return `${min} menit lalu`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} jam lalu`;
  return fmtDate(d, toWibDate(d).slice(0, 4) === toWibDate(now).slice(0, 4) ? "d MMM" : "d MMM yyyy");
}

/** Split newest-first items into "Hari ini" (same WIB day as `now`) and "Sebelumnya". */
export function groupByDay<T extends { createdAt: string }>(items: T[], now: Date = new Date()) {
  const today = toWibDate(now);
  const groups = [
    {
      label: "Hari ini",
      items: items.filter((i) => toWibDate(i.createdAt) === today),
    },
    {
      label: "Sebelumnya",
      items: items.filter((i) => toWibDate(i.createdAt) !== today),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}
