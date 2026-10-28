import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { programKeyPage } from "@/lib/olr/isu";

/** OLR: /program/<key> in one OlrProgramKey; { none: true } without editions, 404 for an unknown program. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const body = await programKeyPage(user, decodeURIComponent((await params).key), rangeParams(req));
  if (body === null) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, body === "none" ? { none: true } : body);
}
