import { NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth";
import { me } from "@/lib/olr/data";

/** OLR test: the signed-in user (OlrMe), 401 otherwise. */
export async function GET() {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return NextResponse.json(me(user));
}
