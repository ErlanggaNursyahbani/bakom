import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { laporanUser } from "@/lib/olr/laporan";
import { stepUp } from "@/lib/reports/brief-ops";

const schema = z.object({ next: z.string(), code: z.string() });

/**
 * OLR: /laporan/verifikasi (stepUpAction; unduh_pdf). Checks the TOTP code with the login MFA budget, sets the
 * step-up cookie and audits; answers StepUpState ({next} on success, {error} otherwise).
 */
export async function POST(req: NextRequest) {
  const user = await laporanUser("unduh_pdf");
  if (user instanceof NextResponse) return user;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  return NextResponse.json(await stepUp(user, session, parsed.data));
}
