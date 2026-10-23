import { can as allowed, type Capability, type Role } from "@/lib/auth/capabilities";

/**
 * Brief workflow rules (pure): draft → in_review → published. Each step also needs the tier capability
 * (lib/auth/capabilities.ts): edit = buat_draf_laporan, submit = ajukan_laporan, approve and
 * request_changes = setujui_terbitkan_laporan.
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

const ACTION_CAPABILITY: Record<WorkflowAction, Capability> = {
  edit: "buat_draf_laporan",
  submit: "ajukan_laporan",
  approve: "setujui_terbitkan_laporan",
  request_changes: "setujui_terbitkan_laporan",
};

const ACTION_DENIED: Record<WorkflowAction, string> = {
  edit: "Peran Anda tidak dapat mengubah laporan.",
  submit: "Peran Anda tidak dapat mengajukan laporan. Minta Analyst atau Admin mengajukannya.",
  approve: "Hanya Admin atau Super Admin yang dapat menyetujui dan menerbitkan.",
  request_changes: "Hanya Admin atau Super Admin yang dapat mengembalikan laporan ke draf.",
};

export function can(action: WorkflowAction, state: WorkflowState, user: { id: string; role: Role }): Check {
  if (!allowed(user, ACTION_CAPABILITY[action])) return { ok: false, reason: ACTION_DENIED[action] };
  const userId = user.id;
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
 * reviewers). Drafts: participants and the tiers that submit drafts (ajukan_laporan), so an Analyst can
 * pick up an Operator's draft. In review and published: every user.
 */
export function canView(brief: BriefAccess, user: { id: string; role: Role }): boolean {
  return brief.status !== "draft" || allowed(user, "ajukan_laporan") || brief.participantIds.includes(user.id);
}
