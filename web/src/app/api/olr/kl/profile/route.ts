import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { olrJson, rangeParams } from "@/lib/olr/data";
import { klProfile } from "@/lib/olr/kl";
import type { OlrKlProfile } from "@/lib/olr/types";

/** OLR: an official's profile (/kl/[slug]) as OlrKlProfile; ?slug= plus the range params. Audited like the page. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const slug = req.nextUrl.searchParams.get("slug");
  const page = slug ? await klProfile(user.id, slug, rangeParams(req)) : null;
  if (!page) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return olrJson(req, { page: page === "none" ? null : page } as OlrKlProfile);
}
