import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { parseDateParam } from "@/lib/format";
import { overviewIsu, olrJson } from "@/lib/olr/data";

/**
 * OLR: the ?isu= issue drawer of Command Overview (?d=&key=), loaded when it opens (getIssueDetail, as (app)/page.tsx).
 * `{ detail: null }` when the key is not in that edition (production then shows no drawer). No audit: the page writes
 * auditView(/isu/<key>, { d, via: "hari-ini" }) when it shows the drawer.
 */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("d");
  const d = parseDateParam(raw ?? undefined) ?? undefined;
  const key = sp.get("key");
  if ((raw && !d) || !key) return NextResponse.json({ error: "Parameter tidak valid" }, { status: 400 });
  const body = await overviewIsu(d, key);
  if (!body) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, body);
}
