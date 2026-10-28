import { NextResponse, type NextRequest } from "next/server";
import { can, getApiUser, type Capability, type SessionUser } from "@/lib/auth";
import { createUser, saveFourEyes, saveSession, saveViral, updateUser, verifyChain } from "@/lib/admin/user-admin";
import { actionJson, jsonForm, notFoundJson, unauthorized } from "@/lib/olr/admin";

/** The server actions of lib/admin/actions.ts, each with the capability it requires. */
const ACTIONS: Record<string, { cap: Capability; run: (admin: SessionUser, form: FormData) => Promise<unknown> }> = {
  "create-user": { cap: "kelola_pengguna", run: createUser },
  "update-user": { cap: "kelola_pengguna", run: updateUser },
  "verify-chain": { cap: "lihat_log_audit", run: (admin) => verifyChain(admin) },
  "save-viral": { cap: "ubah_pengaturan", run: saveViral },
  "save-four-eyes": { cap: "ubah_pengaturan", run: saveFourEyes },
  "save-session": { cap: "ubah_pengaturan", run: saveSession },
};

/** OLR: POST /api/olr/actions/admin/<action> {form fields}: the same capability check, validation, rules and audit. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const user = await getApiUser();
  if (!user) return unauthorized();
  const { action: name } = await params;
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!action || !can(user, action.cap)) return notFoundJson(); // requireCapability -> notFound()
  const form = await jsonForm(req);
  if (form instanceof NextResponse) return form;
  return actionJson(await action.run(user, form));
}
