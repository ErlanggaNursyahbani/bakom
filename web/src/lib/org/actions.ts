"use server";

// Public server actions: each one checks the tier capability, validates its input and audits the change
// (validation, write and audit live in ./mutations, shared with the OLR JSON routes).

import { revalidatePath } from "next/cache";
import { requireCapability } from "@/lib/auth";
import { assignOrg, setOrgStatus, type AssignInput, type OrgActionResult, type StatusInput } from "./mutations";

/**
 * Tugaskan: set the PIC (Responsible) and supporting unit (Consulted) of an action. Derived actions keep their
 * server-side text (the client copy is ignored); Isu kritis recommendations are stored as sent.
 */
export async function assignOrgAction(input: AssignInput): Promise<OrgActionResult> {
  const res = await assignOrg(await requireCapability("tugaskan_aksi"), input);
  if (res.ok) {
    revalidatePath("/org");
    revalidatePath("/");
  }
  return res;
}

/** Status Baru → Dikerjakan → Selesai (any order). Stores a derived action the first time it changes. */
export async function setOrgStatusAction(input: StatusInput): Promise<OrgActionResult> {
  const res = await setOrgStatus(await requireCapability("ubah_status_aksi"), input);
  if (res.ok) revalidatePath("/org");
  return res;
}
