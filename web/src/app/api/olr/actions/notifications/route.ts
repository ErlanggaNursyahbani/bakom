import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getApiUser } from "@/lib/auth";
import { NOTIFICATION_TYPES } from "@/lib/notifications";
import { markAllRead, markRead } from "@/lib/queries/notifications";

const schema = z.union([
  z.object({ id: z.number().int().positive() }),
  z.object({ all: z.literal(true), type: z.enum(NOTIFICATION_TYPES).nullable() }),
]);

/** OLR: the bell's markReadAction ({id}) / markAllReadAction ({all: true, type}); same checks, own rows only. */
export async function POST(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const b = parsed.data;
  return NextResponse.json({ result: "id" in b ? await markRead(user.id, b.id) : await markAllRead(user.id, b.type) });
}
