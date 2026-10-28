import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { isuKeyPage } from "@/lib/olr/isu";

/** OLR: /isu/<key> in one OlrIsuKey (day analysis or period view). 404 where the page calls notFound(). No audit (the page audits). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const body = await isuKeyPage((await params).key, rangeParams(req));
  if (!body) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, body);
}
