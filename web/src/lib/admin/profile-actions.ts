"use server";

// Public server-action endpoints for /profil: each one checks the session itself; the logic (validation, rate limits,
// audit) lives in ./profile, shared with the OLR JSON route (/api/olr/actions/profil).

import { redirect } from "next/navigation";
import { getSession, requireUser } from "@/lib/auth";
import type { ActionState } from "./form-state";
import { changePassword, logoutAll, restartMfa, revokeSession, type ProfileResult } from "./profile";

async function currentSession() {
  await requireUser({ allowTemporaryPassword: true }); // redirects unless fully authenticated
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function settle({ redirect: to, ...state }: ProfileResult): ActionState {
  if (to) redirect(to);
  return state;
}

export async function changePasswordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return settle(await changePassword(await currentSession(), form));
}

export async function restartMfaAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return settle(await restartMfa(await currentSession(), form));
}

export async function revokeSessionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return settle(await revokeSession(await currentSession(), form));
}

export async function logoutAllAction(): Promise<void> {
  settle(await logoutAll(await currentSession()));
}
