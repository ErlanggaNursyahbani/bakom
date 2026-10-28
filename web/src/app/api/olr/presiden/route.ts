import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { OLR_BUNDLE } from "@/lib/olr/bundle";
import { olrJson } from "@/lib/olr/http";

/** OLR: the /presiden page payload (OLR_BUNDLE.presiden.payload, the same function the bundle warms with). */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return olrJson(req, await OLR_BUNDLE.presiden.payload(user, req.nextUrl.searchParams));
}
