import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { laporanUser } from "@/lib/olr/laporan";
import { approveBrief, requestChanges, saveBrief, submitBrief } from "@/lib/reports/brief-ops";

const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), input: z.unknown() }),
  z.object({ op: z.literal("submit"), briefId: z.string() }),
  z.object({ op: z.enum(["approve", "request_changes"]), briefId: z.string(), comment: z.string() }),
]);

/**
 * OLR: the brief editor and workflow (saveBriefAction, submitBriefAction, approveBriefAction, requestChangesAction).
 * Same logic, checks and audit (lib/reports/brief-ops.ts); answers the action's ActionResult.
 */
export async function POST(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const b = parsed.data;
  switch (b.op) {
    case "save":
      return NextResponse.json(await saveBrief(user, b.input));
    case "submit":
      return NextResponse.json(await submitBrief(user, b.briefId));
    case "approve":
      return NextResponse.json(await approveBrief(user, b.briefId, b.comment));
    case "request_changes":
      return NextResponse.json(await requestChanges(user, b.briefId, b.comment));
  }
}
