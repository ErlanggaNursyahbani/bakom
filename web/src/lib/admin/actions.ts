"use server";

// Every export is a public server-action endpoint: each one calls requireCapability(); the logic (zod validation,
// rules, audit) lives in ./user-admin, shared with the OLR JSON routes (/api/olr/actions/admin/*).

import { requireCapability } from "@/lib/auth";
import type { ActionState, ChainState } from "./form-state";
import { createUser, saveFourEyes, saveSession, saveViral, updateUser, verifyChain } from "./user-admin";

export async function createUserAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return createUser(await requireCapability("kelola_pengguna"), form);
}

export async function updateUserAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return updateUser(await requireCapability("kelola_pengguna"), form);
}

export async function verifyChainAction(): Promise<ChainState> {
  return verifyChain(await requireCapability("lihat_log_audit"));
}

export async function saveViralAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return saveViral(await requireCapability("ubah_pengaturan"), form);
}

export async function saveFourEyesAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return saveFourEyes(await requireCapability("ubah_pengaturan"), form);
}

export async function saveSessionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return saveSession(await requireCapability("ubah_pengaturan"), form);
}
