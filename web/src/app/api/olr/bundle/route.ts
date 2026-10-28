import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { buildBundle } from "@/lib/olr/bundle";
import { olrJson } from "@/lib/olr/http";

/**
 * OLR: several modules' default payloads for one edition in one response (?d=&keys=overview,presiden,…), as
 * { [key]: { url, etag, data } }, so the shell can warm the whole menu with one Funnel round trip. No audit rows.
 */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("d");
  const d = parseDateParam(raw ?? undefined) ?? undefined;
  if (raw && !d) return NextResponse.json({ error: "Tanggal tidak valid" }, { status: 400 });
  const keys = (sp.get("keys") ?? "").split(",").filter(Boolean).slice(0, 20);
  return olrJson(req, await buildBundle(user, d, keys));
}
