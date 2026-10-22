/**
 * Brief workflow rules (pure): draft → in_review → published.
 * Published briefs are locked. With 4-eyes on, nobody who wrote any version of the brief or submitted
 * it for review may approve it.
 */

export type BriefStatus = "draft" | "in_review" | "published";
export type BriefKind = "daily" | "media_summary" | "topic" | "statement_map" | "period";
export type WorkflowAction = "edit" | "submit" | "approve" | "request_changes";

export const KIND_LABEL: Record<BriefKind, string> = {
  daily: "Daily Brief",
  media_summary: "Media Summary",
  topic: "Ringkasan Topik",
  statement_map: "Peta Pernyataan",
  period: "Laporan Periode",
};

export const DECISION_LABEL: Record<string, string> = {
  submit: "Mengajukan persetujuan",
  approve: "Menyetujui",
  reject: "Menolak",
  request_changes: "Meminta perubahan",
  publish: "Menerbitkan",
};

export const STATUS_TABS = [
  { value: "draft", label: "Draf" },
  { value: "in_review", label: "Menunggu persetujuan" },
  { value: "published", label: "Terbit" },
] as const satisfies readonly { value: BriefStatus; label: string }[];

export function parseStatusTab(v: string | undefined): BriefStatus {
  return v === "in_review" || v === "published" ? v : "draft";
}

export interface WorkflowState {
  status: BriefStatus;
  /** Everyone who authored a version or submitted the brief (a brief is approved only once). */
  contributorIds: string[];
  fourEyes: boolean;
}

export type Check = { ok: true } | { ok: false; reason: string };

const OK: Check = { ok: true };

export function can(action: WorkflowAction, state: WorkflowState, userId: string): Check {
  switch (action) {
    case "edit":
    case "submit":
      if (state.status === "published") return { ok: false, reason: "Brief sudah terbit dan terkunci." };
      if (state.status === "in_review") return { ok: false, reason: "Brief sedang ditinjau; minta perubahan dulu untuk mengedit." };
      return OK;
    case "request_changes":
      return state.status === "in_review" ? OK : { ok: false, reason: "Hanya brief yang sedang ditinjau." };
    case "approve":
      if (state.status !== "in_review") return { ok: false, reason: "Ajukan persetujuan terlebih dahulu." };
      if (state.fourEyes && state.contributorIds.includes(userId)) {
        return { ok: false, reason: "Prinsip empat mata aktif: penulis atau pengaju brief ini tidak boleh menyetujuinya." };
      }
      return OK;
  }
}

export interface BriefAccess {
  status: BriefStatus;
  /** Creator, version authors and everyone who took a workflow decision on it. */
  participantIds: string[];
}

/**
 * Who may open a brief (docs/ops/klasifikasi-data.md §3.4: drafts are for their makers and
 * reviewers). Drafts: admins and participants. In review and published: every user, since any
 * user other than the brief's own writers may review it.
 */
export function canView(brief: BriefAccess, user: { id: string; role: string }): boolean {
  return brief.status !== "draft" || user.role === "admin" || brief.participantIds.includes(user.id);
}
