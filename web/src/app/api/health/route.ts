import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Public liveness check for the container healthcheck: 200 when the DB answers, else 503. */
export async function GET(): Promise<NextResponse> {
  try {
    await sql`select 1`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("health: DB check failed:", err instanceof Error ? `${err.name}: ${err.message}` : err);
    // TEMP debug: remove once the Supabase connection problem is understood.
    return NextResponse.json({ ok: false, err: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : "?" }, { status: 503 });
  }
}
