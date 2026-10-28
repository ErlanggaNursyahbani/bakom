import "server-only";
import type { SessionUser } from "@/lib/auth";
import { can } from "@/lib/auth/capabilities";
import { listEditionDays } from "@/lib/queries/editions";
import { orgMatrix } from "@/lib/queries/org";
import { selectedEdition } from "@/lib/range";
import type { OlrOrgPage } from "./types";

type Params = Record<string, string | undefined>;

/**
 * Organisasi Deputi I (/org) for /api/olr/org, with the same queries as app/(app)/org/page.tsx: the whole matrix of
 * the selected edition (the page filters it client-side by ?unit= ?asal= ?status= ?q=). Null when there are no editions.
 */
export async function orgPage(user: SessionUser, params: Params): Promise<OlrOrgPage | null> {
  const days = await listEditionDays();
  const date = selectedEdition(
    new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])),
    days.map((d) => d.date),
  );
  if (!date) return null;
  return {
    matrix: await orgMatrix(date),
    canStatus: can(user, "ubah_status_aksi"),
    canAssign: can(user, "tugaskan_aksi"),
  };
}
