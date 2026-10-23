import type { NextRequest } from "next/server";
import { serveDaily } from "@/lib/reports/daily-route";

export const dynamic = "force-dynamic";

/**
 * Stored report PDFs (Daily Brief, Media Summary, Media Summary MBG/BGN): /<date>/<kind> for one edition and
 * /terbaru/<kind> for the newest published one. One catch-all handler: the Hobby plan caps functions per deploy.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (path.length !== 2) return new Response("Not found", { status: 404 });
  const [date, kind] = path;
  return serveDaily(req, kind, date === "terbaru" ? null : date);
}
