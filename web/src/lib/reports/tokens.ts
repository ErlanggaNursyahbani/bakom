/**
 * Signed, short-lived tokens for the PDF flow (pure; the secret is passed in).
 * - step-up: proves the user re-entered an MFA code in THIS session (bound to the session hash).
 * - watermark: who/when/which download, passed from the PDF route to the print page.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** A PDF download needs authentication (login or MFA step-up) within this window. */
export const FRESH_AUTH_MS = 10 * 60 * 1000;
/** The print page accepts a watermark token for this long after the PDF route minted it. */
export const WATERMARK_TTL_MS = 5 * 60 * 1000;

function mac(secret: string, purpose: string, payload: string): string {
  return createHmac("sha256", secret).update(`${purpose}\n${payload}`).digest("base64url");
}

function macEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// --- step-up -----------------------------------------------------------------

export function signStepUp(secret: string, sessionHash: string, at: number): string {
  return `${at}.${mac(secret, "stepup", `${sessionHash}.${at}`)}`;
}

/** Timestamp (ms) of a valid step-up for this session, or null. */
export function readStepUp(secret: string, sessionHash: string, token: string | undefined): number | null {
  const m = /^(\d{10,16})\.([\w-]{20,})$/.exec(token ?? "");
  if (!m) return null;
  const at = Number(m[1]);
  return macEqual(m[2], mac(secret, "stepup", `${sessionHash}.${at}`)) ? at : null;
}

/** Fresh = the session was created (password + MFA) or stepped up within FRESH_AUTH_MS. */
export function isFreshAuth(now: number, sessionCreatedAt: number, stepUpAt: number | null): boolean {
  const last = Math.max(sessionCreatedAt, stepUpAt ?? 0);
  return last <= now + 60_000 && now - last < FRESH_AUTH_MS;
}

// --- watermark ---------------------------------------------------------------

export interface Watermark {
  /** downloader email */
  e: string;
  /** brief id */
  b: string;
  /** download id */
  i: string;
  /** issued at (ms) */
  t: number;
}

export function signWatermark(secret: string, wm: Watermark): string {
  const payload = Buffer.from(JSON.stringify(wm)).toString("base64url");
  return `${payload}.${mac(secret, "watermark", payload)}`;
}

export function readWatermark(secret: string, token: string | undefined, briefId: string, now = Date.now()): Watermark | null {
  const [payload, sig, extra] = (token ?? "").split(".");
  if (!payload || !sig || extra !== undefined || payload.length > 2000) return null;
  if (!macEqual(sig, mac(secret, "watermark", payload))) return null;
  try {
    const wm = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Watermark;
    if (wm.b !== briefId || typeof wm.e !== "string" || typeof wm.i !== "string") return null;
    if (typeof wm.t !== "number" || now - wm.t > WATERMARK_TTL_MS || wm.t > now + 60_000) return null;
    return wm;
  } catch {
    return null;
  }
}

// --- redirects ---------------------------------------------------------------

const BRIEF_PATH = /^\/(api\/)?laporan\/[0-9a-f-]{36}(\/pdf)?$/;

/** Where to go after a step-up: only brief pages and their PDF route. */
export function stepUpNext(v: unknown): string {
  return typeof v === "string" && BRIEF_PATH.test(v) ? v : "/laporan";
}
