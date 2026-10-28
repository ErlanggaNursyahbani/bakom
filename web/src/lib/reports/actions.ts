"use server";

// Every export is a public server action: each one calls requireUser()/requireCapability(); the logic (input
// validation, workflow checks inside lockBrief, audit) lives in brief-ops.ts, shared with the OLR JSON routes.

import { redirect } from "next/navigation";
import { getSession, requireCapability, requireUser } from "@/lib/auth";
import {
  approveBrief,
  editionDraftHref,
  periodDraftHref,
  quickDraftHref,
  requestChanges,
  saveBrief,
  stepUp,
  submitBrief,
  topicDraftHref,
  type ActionResult,
  type SaveBriefInput,
  type StepUpState,
} from "./brief-ops";

export type { ActionResult, StepUpState } from "./brief-ops";

/** Save the editor content as a new version (manual save or autosave). */
export async function saveBriefAction(input: SaveBriefInput): Promise<ActionResult> {
  return saveBrief(await requireUser(), input);
}

export async function submitBriefAction(briefId: string): Promise<ActionResult> {
  return submitBrief(await requireUser(), briefId);
}

/** Approve and publish in one step: the brief becomes read-only at its current version. */
export async function approveBriefAction(briefId: string, comment: string): Promise<ActionResult> {
  return approveBrief(await requireUser(), briefId, comment);
}

/** Send an in-review brief back to draft with a required comment. */
export async function requestChangesAction(briefId: string, comment: string): Promise<ActionResult> {
  return requestChanges(await requireUser(), briefId, comment);
}

/** "Buat draft dari edisi": template (or LLM hook) daily brief for the chosen edition. */
export async function createDraftFromEditionAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  redirect(await editionDraftHref(user, form.get("d")));
}

/** "Generate cepat": one of the five report drafts from the edition's stored data (lib/reports/quick.ts). */
export async function createQuickDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  redirect(await quickDraftHref(user, { jenis: form.get("jenis"), d: form.get("d"), isu: form.get("isu") }));
}

/** "Report Topik Custom": a draft from one text request, or back with clarify chips. */
export async function createTopicDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  redirect(await topicDraftHref(user, { topik: form.get("topik"), d: form.get("d") }));
}

/** "Buat laporan periode": template period report over the chooser's range (?r / ?from&to, as in the URL). */
export async function createPeriodDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  redirect(await periodDraftHref(user, Object.fromEntries(["r", "d", "from", "to"].map((k) => [k, form.get(k)]))));
}

/** Re-enter the TOTP code to unlock downloads for 10 minutes (same budget/replay rules as login MFA). */
export async function stepUpAction(_prev: StepUpState, form: FormData): Promise<StepUpState> {
  const user = await requireCapability("unduh_pdf");
  const session = await getSession();
  if (!session) redirect("/login");
  return stepUp(user, session, { next: form.get("next"), code: form.get("code") });
}
