import { createHash } from "node:crypto";

/**
 * Opaque, non-secret id for a session row, safe to put in a form field.
 * (token_hash is already an HMAC, but we still don't hand it to the browser.)
 */
export function sessionRef(tokenHash: string): string {
  return createHash("sha256").update(`ref:${tokenHash}`).digest("hex").slice(0, 24);
}

/** "Chrome · macOS" from a user-agent string; "Perangkat tidak dikenal" when it can't tell. */
export function describeUserAgent(ua: string | null): string {
  if (!ua) return "Perangkat tidak dikenal";
  const browser =
    (/Edg\//.test(ua) && "Edge") ||
    (/OPR\//.test(ua) && "Opera") ||
    (/Firefox\//.test(ua) && "Firefox") ||
    (/(Chrome|CriOS)\//.test(ua) && "Chrome") ||
    (/Safari\//.test(ua) && "Safari") ||
    null;
  const os =
    (/iPhone|iPad|iPod/.test(ua) && "iOS") ||
    (/Android/.test(ua) && "Android") ||
    (/Windows/.test(ua) && "Windows") ||
    (/Mac OS X|Macintosh/.test(ua) && "macOS") ||
    (/Linux/.test(ua) && "Linux") ||
    null;
  return [browser, os].filter(Boolean).join(" · ") || "Perangkat tidak dikenal";
}
