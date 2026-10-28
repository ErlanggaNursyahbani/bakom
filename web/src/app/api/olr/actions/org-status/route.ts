import { NextResponse, type NextRequest } from "next/server";
import { can, getApiUser } from "@/lib/auth";
import type { OlrOrgActionResult } from "@/lib/olr/types";
import { setOrgStatus } from "@/lib/org/mutations";

/** OLR: the /org status change (setOrgStatusAction); same capability, validation, write and audit. */
export async function POST(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  if (!can(user, "ubah_status_aksi")) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });
  const body = await req.json().catch(() => null);
  return NextResponse.json((await setOrgStatus(user, body)) satisfies OlrOrgActionResult);
}
