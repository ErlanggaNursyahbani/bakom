import "server-only";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import type { Session } from "@/lib/auth";
import { FRESH_AUTH_MS, isFreshAuth, readStepUp, signStepUp } from "./tokens";

/** Step-up cookie: proof of a recent MFA re-entry, bound to the current session. */
const STEP_UP_COOKIE_SECURE = "__Host-bakom_stepup";
const STEP_UP_COOKIE_DEV = "bakom_stepup";

function secure(): boolean {
  const e = env();
  return e.COOKIE_SECURE ? e.COOKIE_SECURE === "true" : e.NODE_ENV === "production";
}

export async function hasFreshAuth(session: Session): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(STEP_UP_COOKIE_SECURE)?.value ?? jar.get(STEP_UP_COOKIE_DEV)?.value;
  const stepUpAt = readStepUp(env().SESSION_SECRET, session.tokenHash, token);
  return isFreshAuth(Date.now(), session.createdAt.getTime(), stepUpAt);
}

/** Server actions only. */
export async function setStepUpCookie(session: Session): Promise<void> {
  const jar = await cookies();
  jar.set(secure() ? STEP_UP_COOKIE_SECURE : STEP_UP_COOKIE_DEV, signStepUp(env().SESSION_SECRET, session.tokenHash, Date.now()), {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    path: "/",
    maxAge: FRESH_AUTH_MS / 1000,
  });
}
