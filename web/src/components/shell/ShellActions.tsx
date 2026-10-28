"use client";

import { createContext, useContext } from "react";
import { markAllReadAction, markReadAction } from "@/components/notifications/actions";
import { logoutAction } from "@/lib/auth/actions";

/**
 * The shell's mutations. Production uses the server actions; the OLR build (components/olr/OlrAppShell) provides
 * JSON-route versions, since its server has no database.
 */
export interface ShellActions {
  logout: () => Promise<void>;
  markRead: (id: number) => Promise<boolean>;
  markAllRead: (type: string | null) => Promise<number>;
}

export const ShellActionsContext = createContext<ShellActions>({
  logout: logoutAction,
  markRead: markReadAction,
  markAllRead: markAllReadAction,
});

export const useShellActions = () => useContext(ShellActionsContext);
