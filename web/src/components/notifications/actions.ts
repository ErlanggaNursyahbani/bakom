"use server";

// Public server actions: each calls requireUser() and validates its input; queries are scoped to that user.

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { NOTIFICATION_TYPES } from "@/lib/notifications";
import { markAllRead, markRead } from "@/lib/queries/notifications";

export async function markReadAction(id: number): Promise<boolean> {
  const user = await requireUser();
  const parsed = z.number().int().positive().safeParse(id);
  return parsed.success ? markRead(user.id, parsed.data) : false;
}

export async function markAllReadAction(type: string | null): Promise<number> {
  const user = await requireUser();
  const parsed = z.enum(NOTIFICATION_TYPES).nullable().safeParse(type);
  return parsed.success ? markAllRead(user.id, parsed.data) : 0;
}
