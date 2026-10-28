import { NextResponse, type NextRequest } from "next/server";
import { olrJson } from "@/lib/olr/http";
import { laporanUser } from "@/lib/olr/laporan";
import type { OlrLaporanVerifikasi } from "@/lib/olr/types";
import { stepUpNext } from "@/lib/reports/tokens";

/** OLR: /laporan/verifikasi's checked ?next= (a brief PDF/HTML path, else /laporan) and its back link. */
export async function GET(req: NextRequest) {
  const user = await laporanUser();
  if (user instanceof NextResponse) return user;
  const next = stepUpNext(req.nextUrl.searchParams.get("next"));
  return olrJson(req, { next, back: next.replace(/^\/api/, "").replace(/\/pdf$/, "") } satisfies OlrLaporanVerifikasi);
}
