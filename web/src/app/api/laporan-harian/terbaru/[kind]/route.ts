import type { NextRequest } from "next/server";
import { serveDaily } from "@/lib/reports/daily-route";

export const dynamic = "force-dynamic";

/** Stable URL for the newest published report of a kind (the Overview "Unduh Daily Brief" button). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  return serveDaily(req, (await params).kind, null);
}
