import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseType } from "@/lib/notifications";
import { listNotifications } from "@/lib/queries/notifications";

export const dynamic = "force-dynamic";

/** The signed-in user's own notifications: ?unread=1 (only unread) &type=isu|laporan|sistem|akun. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const p = req.nextUrl.searchParams;
  const feed = await listNotifications(user.id, {
    unreadOnly: p.get("unread") === "1",
    type: parseType(p.get("type")),
  });
  return NextResponse.json(feed, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
