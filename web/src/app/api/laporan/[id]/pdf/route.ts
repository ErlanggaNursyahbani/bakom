import { NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth";

// Owner: reports — renders /laporan/[id]/print to a watermarked PDF (playwright-core) and audits 'brief.download'.
export async function GET() {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  return NextResponse.json({ error: "Belum tersedia" }, { status: 501 });
}
