import { NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth";
import { demoNoLogin } from "@/lib/auth/demo";
import type { OlrAuthMode } from "@/lib/olr/types";

/** OLR: what the login page needs before the form (public): demo mode text, and whether a full session already exists. */
export async function GET() {
  const body: OlrAuthMode = { demo: demoNoLogin(), signedIn: !!(await getApiUser()) };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
