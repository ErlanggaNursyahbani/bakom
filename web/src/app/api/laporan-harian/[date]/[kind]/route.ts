import type { NextRequest } from "next/server";
import { serveDaily } from "@/lib/reports/daily-route";

export const dynamic = "force-dynamic";

/** One edition's stored report PDF (Daily Brief, Media Summary, Media Summary MBG/BGN). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ date: string; kind: string }> }) {
  const { date, kind } = await params;
  return serveDaily(req, kind, date);
}
