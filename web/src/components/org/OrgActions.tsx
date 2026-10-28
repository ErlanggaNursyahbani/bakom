"use client";

import { createContext, useContext } from "react";
import { assignOrgAction, setOrgStatusAction } from "@/lib/org/actions";
import type { AssignInput, OrgActionResult, StatusInput } from "@/lib/org/mutations";

/**
 * Tugaskan / status mutations. Production uses the server actions and refreshes the server page; the OLR build
 * (app/(app)/org/page.olr.tsx) provides JSON-route versions that refetch its payload, since its server has no database.
 */
export interface OrgActions {
  assign: (input: AssignInput) => Promise<OrgActionResult>;
  setStatus: (input: StatusInput) => Promise<OrgActionResult>;
  /** After a successful change. */
  refresh?: () => void;
}

export const OrgActionsContext = createContext<OrgActions>({ assign: assignOrgAction, setStatus: setOrgStatusAction });

export const useOrgActions = () => useContext(OrgActionsContext);
