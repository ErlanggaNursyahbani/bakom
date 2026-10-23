/**
 * Signed, short-lived tokens for the PDF flow (pure; the secret is passed in).
 * - step-up: proves the user re-entered an MFA code in THIS session (bound to the session hash).
 * - print: authorises the renderer's one request for /laporan/<id>/print (no session cookie over plain
 *   http) and carries who/when/which download for the watermark.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** A PDF download needs authentication (login or MFA step-up) within this window. */
export const FRESH_AUTH_MS = 10 * 60 * 1000;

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

// --- print token ---------------------------------------------------------------

/** Max lifetime of a print token: the renderer must load the print page within this window. */
export const PRINT_TOKEN_TTL_MS = 60 * 1000;
/** Header the PDF route sends (via the renderer) to authenticate the print page without a session cookie. */
export const PRINT_TOKEN_HEADER = "x-bakom-print-token";

/** Authorises one render of one brief version and carries that download's watermark. */
export interface PrintToken {
  /** downloader email */
  e: string;
  /** brief id */
  b: string;
  /** brief version being printed */
  v: number;
  /** download id */
  i: string;
  /** issued at (ms) */
  t: number;
}

export function signPrintToken(secret: string, tok: PrintToken): string {
  const payload = Buffer.from(JSON.stringify(tok)).toString("base64url");
  return `${payload}.${mac(secret, "print", payload)}`;
}

/** The token if it is genuine, for this brief, and younger than PRINT_TOKEN_TTL_MS; else null. */
export function readPrintToken(secret: string, token: string | null | undefined, briefId: string, now = Date.now()): PrintToken | null {
  const [payload, sig, extra] = (token ?? "").split(".");
  if (!payload || !sig || extra !== undefined || payload.length > 2000) return null;
  if (!macEqual(sig, mac(secret, "print", payload))) return null;
  try {
    const tok = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as PrintToken;
    if (tok.b !== briefId || typeof tok.e !== "string" || typeof tok.i !== "string" || !Number.isInteger(tok.v)) return null;
    if (typeof tok.t !== "number" || now - tok.t > PRINT_TOKEN_TTL_MS || tok.t > now + 5_000) return null;
    return tok;
  } catch {
    return null;
  }
}

// --- redirects ---------------------------------------------------------------

const BRIEF_PATH = /^\/(api\/)?laporan\/[0-9a-f-]{36}(\/pdf|\/html)?$/;

/** Where to go after a step-up: only brief pages and their PDF / HTML download routes. */
export function stepUpNext(v: unknown): string {
  return typeof v === "string" && BRIEF_PATH.test(v) ? v : "/laporan";
}
