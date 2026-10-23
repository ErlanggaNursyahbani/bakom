"use server";

// Public server actions: each one checks the tier capability, validates its input and audits the change.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireCapability } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { findDerived } from "@/lib/queries/org";
import { SOURCES, STATUSES, toItem, type OrgItem } from "./rules";
import { UNIT_KEYS } from "./units";

export type OrgActionResult = { ok: true } | { ok: false; error: string };

const key = {
  editionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.enum(SOURCES),
  sourceRef: z.string().trim().min(1).max(120),
};
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const assignSchema = z
  .object({
    ...key,
    what: z.string().trim().min(1).max(1000),
    informed: text(300),
    whenText: text(120),
    isu: text(160),
    priority: z.enum(["P1", "P2", "P3"]),
    pic: z.enum(UNIT_KEYS),
    support: z.enum(UNIT_KEYS).nullish(),
  })
  .refine((a) => a.support !== a.pic, "Pendukung harus berbeda dari PIC.");
export type AssignInput = z.input<typeof assignSchema>;

const statusSchema = z.object({ ...key, status: z.enum(STATUSES) });
export type StatusInput = z.input<typeof statusSchema>;

class ActionError extends Error {}

function fail(err: unknown): OrgActionResult {
  if (err instanceof ActionError) return { ok: false, error: err.message };
  console.error("[org] action failed", err);
  return { ok: false, error: "Terjadi kesalahan di server. Coba lagi." };
}

/** Row values for an action that is stored for the first time. */
const rowOf = (i: OrgItem) => ({
  editionDate: i.editionDate,
  source: i.source,
  sourceRef: i.sourceRef,
  what: i.what,
  informed: i.informed,
  whenText: i.whenText,
  isu: i.isu,
  priority: i.priority,
  picUnit: i.pic,
  supportUnits: i.support,
  dueAt: i.dueAt,
});

/**
 * Tugaskan: set the PIC (Responsible) and supporting unit (Consulted) of an action. Derived actions keep their
 * server-side text (the client copy is ignored); Isu kritis recommendations are stored as sent.
 */
export async function assignOrgAction(
  input: AssignInput,
): Promise<OrgActionResult> {
  const user = await requireCapability("tugaskan_aksi");
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data penugasan tidak valid.",
    };
  const a = parsed.data;
  try {
    const [edition] =
      await sql`select 1 from editions where date = ${a.editionDate}`;
    if (!edition) throw new ActionError("Edisi tidak ditemukan.");
    const derived = await findDerived(a.editionDate, a.source, a.sourceRef);
    if (!derived && a.source !== "isu")
      throw new ActionError("Aksi ini tidak ada di data edisi tersebut.");
    const { what, informed, whenText, isu, priority } = a;
    const base =
      derived ??
      toItem(
        {
          source: "isu",
          sourceRef: a.sourceRef,
          what,
          informed,
          whenText,
          isu,
          priority,
        },
        a.editionDate,
      );
    const support = a.support ? [a.support] : [];
    await sql.begin(async (tx) => {
      const [row] = await tx<{ id: number }[]>`
        insert into org_actions ${tx({ ...rowOf(base), picUnit: a.pic, supportUnits: support, auto: false, assignedBy: user.id, assignedAt: new Date() })}
        on conflict (edition_date, source, source_ref) do update
          set pic_unit = excluded.pic_unit, support_units = excluded.support_units, auto = false,
              assigned_by = excluded.assigned_by, assigned_at = excluded.assigned_at, updated_at = now()
        returning id`;
      await writeAudit(
        {
          actorId: user.id,
          action: "org.assign",
          targetType: "org_action",
          targetId: String(row.id),
          meta: {
            editionDate: a.editionDate,
            source: a.source,
            sourceRef: a.sourceRef,
            pic: a.pic,
            support,
          },
        },
        tx,
      );
    });
  } catch (err) {
    return fail(err);
  }
  revalidatePath("/org");
  revalidatePath("/");
  return { ok: true };
}

/** Status Baru → Dikerjakan → Selesai (any order). Stores a derived action the first time it changes. */
export async function setOrgStatusAction(
  input: StatusInput,
): Promise<OrgActionResult> {
  const user = await requireCapability("ubah_status_aksi");
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Status tidak valid." };
  const s = parsed.data;
  try {
    const derived = await findDerived(s.editionDate, s.source, s.sourceRef);
    await sql.begin(async (tx) => {
      if (derived)
        await tx`insert into org_actions ${tx(rowOf(derived))} on conflict (edition_date, source, source_ref) do nothing`;
      const [row] = await tx<{ id: number; status: string }[]>`
        select id, status from org_actions
        where edition_date = ${s.editionDate} and source = ${s.source} and source_ref = ${s.sourceRef}
        for update`;
      if (!row) throw new ActionError("Aksi tidak ditemukan.");
      if (row.status === s.status) return;
      await tx`update org_actions set status = ${s.status}, updated_at = now() where id = ${row.id}`;
      await tx`insert into org_action_status_history ${tx({ actionId: row.id, fromStatus: row.status, toStatus: s.status, actorId: user.id })}`;
      await writeAudit(
        {
          actorId: user.id,
          action: "org.status",
          targetType: "org_action",
          targetId: String(row.id),
          meta: { from: row.status, to: s.status },
        },
        tx,
      );
    });
  } catch (err) {
    return fail(err);
  }
  revalidatePath("/org");
  return { ok: true };
}
