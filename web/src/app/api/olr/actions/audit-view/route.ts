import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { auditView } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";

const schema = z.object({
  page: z.string().regex(/^\/[\w\-/.]*$/).max(200),
  meta: z.record(z.string().max(40), z.union([z.string().max(200), z.number()])).refine((m) => Object.keys(m).length <= 10).optional(),
});

/**
 * OLR: audit a page view when the page is actually shown (useOlrAuditView), so GET payloads (which may be
 * prefetched or bundled) never write view rows. Same entry as the server pages' auditView().
 */
export async function POST(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  await auditView(user.id, parsed.data.page, parsed.data.meta ?? {});
  return NextResponse.json({ ok: true });
}
