"use client";

import type { OrgActions } from "@/components/org/OrgActions";
import { invalidateAfter } from "@/lib/olr/client/invalidate";
import { olrPost } from "@/lib/olr/client/olrPost";
import type { OlrOrgActionResult } from "@/lib/olr/types";

/** Network failures and 403s come back as the action's `{ ok: false, error }` shape, which the components toast. */
async function post(path: string, body: unknown): Promise<OlrOrgActionResult> {
  try {
    return await olrPost<OlrOrgActionResult>(path, body);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * OrgActionsContext value for the OLR build (/org matrix, Tugaskan on Command Overview): the JSON routes, then the
 * payloads that show assignments are refetched (as assignOrgAction's revalidatePath("/org") + ("/")).
 */
export const OLR_ORG_ACTIONS: OrgActions = {
  assign: (input) => post("/api/olr/actions/org-assign", input),
  setStatus: (input) => post("/api/olr/actions/org-status", input),
  refresh: () => invalidateAfter("org"),
};
