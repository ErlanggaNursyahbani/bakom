import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { auditView, writeAudit } from "@/lib/audit";
import { can, getApiUser } from "@/lib/auth";

const scalar = z.union([z.string().max(200), z.number(), z.boolean(), z.null()]);
const meta = z
  .record(z.string().max(40), z.union([scalar, z.record(z.string().max(40), scalar).refine((m) => Object.keys(m).length <= 10)]))
  .refine((m) => Object.keys(m).length <= 10);

const schema = z.union([
  z.object({ page: z.string().regex(/^\/[\w\-/.]*$/).max(200), meta: meta.optional() }).strict(),
  // /isu?q=: the actor profile entry production writes on every render (targetId = the actor's key, null = no match).
  z.object({ action: z.literal("actor.profile"), targetId: z.string().max(200).nullable(), meta }).strict(),
]);

/**
 * OLR: audit a page view when the page is actually shown (useOlrAudit), so GET payloads (which may be
 * prefetched or bundled) never write view rows. Same entries as the server pages' auditView() / writeAudit().
 */
export async function POST(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const e = parsed.data;
  if ("action" in e) {
    // Only users who can profile get a profile (and its entry) on the page.
    if (!can(user, "profiling_aktor")) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
    await writeAudit({ actorId: user.id, action: e.action, targetType: "actor", targetId: e.targetId, meta: e.meta });
  } else {
    await auditView(user.id, e.page, e.meta ?? {});
  }
  return NextResponse.json({ ok: true });
}
