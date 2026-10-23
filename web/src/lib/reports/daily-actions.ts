"use server";

// Public server actions: each checks the capability itself and validates its input.

import { z } from "zod";
import { sql } from "@/lib/db";
import { requireCapability } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import type { DailyKind } from "./daily";

export type DailyActionResult = { ok: true } | { ok: false; error: string };

const id = z.number().int().positive();

/**
 * Publish (Terbitkan) or reject (Tolak) a pipeline-built draft. Only a draft changes, so two reviewers acting
 * at once cannot both win; publishing makes it downloadable for every role and queues it for the Lark DM.
 */
async function review(reportId: number, to: "published" | "rejected"): Promise<DailyActionResult> {
  const user = await requireCapability("setujui_terbitkan_laporan");
  if (!id.safeParse(reportId).success) return { ok: false, error: "Laporan tidak valid." };
  const published = to === "published";
  const row = await sql.begin(async (tx) => {
    const [r] = await tx<{ kind: DailyKind; editionDate: string }[]>`
      update generated_reports
      set status = ${to}, published_by = ${published ? user.id : null}, published_at = case when ${published} then now() end
      where id = ${reportId} and status = 'draft'
      returning kind, edition_date`;
    if (r) {
      await writeAudit(
        {
          actorId: user.id,
          action: published ? "report.publish" : "report.reject",
          targetType: "generated_report",
          targetId: String(reportId),
          meta: { kind: r.kind, date: r.editionDate },
        },
        tx,
      );
    }
    return r;
  });
  if (!row)
    return {
      ok: false,
      error: "Laporan sudah ditinjau atau tidak ada lagi. Muat ulang halaman.",
    };
  return { ok: true };
}

export async function publishDailyAction(reportId: number): Promise<DailyActionResult> {
  return review(reportId, "published");
}

export async function rejectDailyAction(reportId: number): Promise<DailyActionResult> {
  return review(reportId, "rejected");
}

/**
 * Tarik: a published report goes back to a draft, so Viewers no longer see it and the next pipeline run for that
 * date (deploy/imac/README.md) may rebuild it. delivered_at is kept: a re-publish is not sent to Lark again.
 */
export async function withdrawDailyAction(reportId: number): Promise<DailyActionResult> {
  const user = await requireCapability("ajukan_laporan");
  if (!id.safeParse(reportId).success) return { ok: false, error: "Laporan tidak valid." };
  const row = await sql.begin(async (tx) => {
    const [r] = await tx<{ kind: DailyKind; editionDate: string }[]>`
      update generated_reports set status = 'draft', published_by = null, published_at = null
      where id = ${reportId} and status = 'published'
      returning kind, edition_date`;
    if (r) {
      await writeAudit(
        {
          actorId: user.id,
          action: "report.withdraw",
          targetType: "generated_report",
          targetId: String(reportId),
          meta: { kind: r.kind, date: r.editionDate },
        },
        tx,
      );
    }
    return r;
  });
  if (!row)
    return {
      ok: false,
      error: "Laporan sudah ditarik atau tidak ada lagi. Muat ulang halaman.",
    };
  return { ok: true };
}
