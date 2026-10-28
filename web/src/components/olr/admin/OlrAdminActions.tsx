"use client";

import type { ReactNode } from "react";
import { AdminActionsContext, type AdminActions } from "@/components/admin/AdminActions";
import type { ActionState } from "@/lib/admin/form-state";
import { OlrHttpError } from "@/lib/olr/client/core";
import { olrPost } from "@/lib/olr/client/olrPost";
import { invalidateOlr } from "@/lib/olr/client/useOlr";
import type { OlrActionResult } from "@/lib/olr/types";

/**
 * POST the form's fields to an OLR action route; the result feeds useActionState exactly like the server action's.
 * `redirect` → full navigation (as the server action's redirect()); success → refetch `invalidate` (as revalidatePath).
 */
async function post(path: string, form: FormData | null, invalidate?: string): Promise<OlrActionResult> {
  try {
    const r = await olrPost<OlrActionResult>(path, form ? Object.fromEntries(form) : {});
    if (r.redirect) {
      window.location.assign(r.redirect);
      return {};
    }
    if (r.ok && invalidate) invalidateOlr(invalidate);
    return r;
  } catch (e) {
    if (e instanceof OlrHttpError && e.status === 401) return {}; // olrPost is already sending the browser to /login
    return { error: e instanceof Error ? e.message : String(e), at: Date.now() };
  }
}

const form =
  (path: string, invalidate?: string) =>
  (_prev: ActionState, data: FormData): Promise<ActionState> =>
    post(path, data, invalidate);

const ACTIONS: AdminActions = {
  createUser: form("/api/olr/actions/admin/create-user", "/api/olr/admin/pengguna"),
  updateUser: form("/api/olr/actions/admin/update-user", "/api/olr/admin/pengguna"),
  verifyChain: () => post("/api/olr/actions/admin/verify-chain", null),
  saveViral: form("/api/olr/actions/admin/save-viral", "/api/olr/admin/pengaturan"),
  saveFourEyes: form("/api/olr/actions/admin/save-four-eyes", "/api/olr/admin/pengaturan"),
  saveSession: form("/api/olr/actions/admin/save-session", "/api/olr/admin/pengaturan"),
  changePassword: form("/api/olr/actions/profil/change-password", "/api/olr/profil"),
  restartMfa: form("/api/olr/actions/profil/restart-mfa"),
  revokeSession: form("/api/olr/actions/profil/revoke-session", "/api/olr/profil"),
  logoutAll: async () => {
    await post("/api/olr/actions/profil/logout-all", null);
  },
};

/** OLR build: the Sistem / Profil forms post to the JSON routes instead of the server actions. */
export function OlrAdminActions({ children }: { children: ReactNode }) {
  return <AdminActionsContext value={ACTIONS}>{children}</AdminActionsContext>;
}
