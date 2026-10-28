"use client";

import { createContext, useContext } from "react";
import { createUserAction, saveFourEyesAction, saveSessionAction, saveViralAction, updateUserAction, verifyChainAction } from "@/lib/admin/actions";
import type { ActionState, ChainState } from "@/lib/admin/form-state";
import { changePasswordAction, logoutAllAction, restartMfaAction, revokeSessionAction } from "@/lib/admin/profile-actions";

type FormAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * The mutations of the Sistem pages and /profil. Production uses the server actions; the OLR build
 * (components/olr/admin/OlrAdminActions) provides JSON-route versions, since its server has no database.
 */
export interface AdminActions {
  createUser: FormAction;
  updateUser: FormAction;
  verifyChain: (prev: ChainState) => Promise<ChainState>;
  saveViral: FormAction;
  saveFourEyes: FormAction;
  saveSession: FormAction;
  changePassword: FormAction;
  restartMfa: FormAction;
  revokeSession: FormAction;
  logoutAll: () => Promise<void>;
}

export const AdminActionsContext = createContext<AdminActions>({
  createUser: createUserAction,
  updateUser: updateUserAction,
  verifyChain: verifyChainAction,
  saveViral: saveViralAction,
  saveFourEyes: saveFourEyesAction,
  saveSession: saveSessionAction,
  changePassword: changePasswordAction,
  restartMfa: restartMfaAction,
  revokeSession: revokeSessionAction,
  logoutAll: logoutAllAction,
});

export const useAdminActions = () => useContext(AdminActionsContext);
