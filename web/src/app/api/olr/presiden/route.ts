import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { presidenPage, shell, olrJson } from "@/lib/olr/data";

/** OLR test: everything President Watch and its shell render (both persons), in one OlrPresiden. ?d= / ?r= / ?from&to. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const params = {
    d: sp.get("d") ?? undefined,
    r: sp.get("r") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  };
  const [sh, page] = await Promise.all([shell(user, params), presidenPage(params)]);
  return olrJson(req, { shell: sh, page });
}
