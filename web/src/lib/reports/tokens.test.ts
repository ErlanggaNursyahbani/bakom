import { describe, expect, it } from "vitest";
import { FRESH_AUTH_MS, isFreshAuth, readStepUp, PRINT_TOKEN_TTL_MS, readPrintToken, signPrintToken, signStepUp, stepUpNext } from "./tokens";

const secret = "s".repeat(40);
const now = Date.UTC(2026, 9, 21, 1, 0, 0);
const briefId = "609e4a6c-5b17-43c9-b76f-e9181e1176e0";

describe("step-up token", () => {
  it("round-trips for the same session only", () => {
    const t = signStepUp(secret, "hash-a", now);
    expect(readStepUp(secret, "hash-a", t)).toBe(now);
    expect(readStepUp(secret, "hash-b", t)).toBeNull();
    expect(readStepUp("x".repeat(40), "hash-a", t)).toBeNull();
  });

  it("rejects tampered or malformed tokens", () => {
    const t = signStepUp(secret, "hash-a", now);
    expect(readStepUp(secret, "hash-a", t.replace(String(now), String(now + 1)))).toBeNull();
    expect(readStepUp(secret, "hash-a", undefined)).toBeNull();
    expect(readStepUp(secret, "hash-a", "garbage")).toBeNull();
  });
});

describe("isFreshAuth", () => {
  it("is fresh within 10 minutes of login or step-up", () => {
    expect(isFreshAuth(now, now - FRESH_AUTH_MS + 1000, null)).toBe(true);
    expect(isFreshAuth(now, now - FRESH_AUTH_MS - 1, null)).toBe(false);
    expect(isFreshAuth(now, now - 3600_000, now - 60_000)).toBe(true);
    expect(isFreshAuth(now, now - 3600_000, now - FRESH_AUTH_MS - 1)).toBe(false);
  });

  it("ignores timestamps from the future", () => {
    expect(isFreshAuth(now, now - 3600_000, now + 3600_000)).toBe(false);
  });
});

describe("print token", () => {
  const tok = { e: "analis@bakom.test", b: briefId, v: 3, i: "dl-1", t: now };

  it("round-trips within 60 s for the same brief", () => {
    const t = signPrintToken(secret, tok);
    expect(readPrintToken(secret, t, briefId, now + 1000)).toEqual(tok);
    expect(readPrintToken(secret, t, briefId, now + PRINT_TOKEN_TTL_MS + 1)).toBeNull();
    expect(readPrintToken(secret, t, "00000000-0000-0000-0000-000000000000", now)).toBeNull();
    expect(PRINT_TOKEN_TTL_MS).toBeLessThanOrEqual(60_000);
  });

  it("rejects forged, future-dated and malformed tokens", () => {
    const t = signPrintToken(secret, tok);
    const [, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...tok, e: "lain@x.id" })).toString("base64url");
    expect(readPrintToken(secret, `${forged}.${sig}`, briefId, now)).toBeNull();
    expect(readPrintToken("other-secret-other-secret-other-secret", t, briefId, now)).toBeNull();
    expect(readPrintToken(secret, signPrintToken(secret, { ...tok, t: now + 60_000 }), briefId, now)).toBeNull();
    expect(readPrintToken(secret, undefined, briefId, now)).toBeNull();
    expect(readPrintToken(secret, "a.b.c", briefId, now)).toBeNull();
  });
});

describe("stepUpNext", () => {
  it("only allows brief pages and their PDF route", () => {
    expect(stepUpNext(`/api/laporan/${briefId}/pdf`)).toBe(`/api/laporan/${briefId}/pdf`);
    expect(stepUpNext(`/api/laporan/${briefId}/html`)).toBe(`/api/laporan/${briefId}/html`);
    expect(stepUpNext(`/api/laporan/${briefId}/csv`)).toBe("/laporan");
    expect(stepUpNext(`/laporan/${briefId}`)).toBe(`/laporan/${briefId}`);
    expect(stepUpNext("https://evil.example/")).toBe("/laporan");
    expect(stepUpNext("//evil.example")).toBe("/laporan");
    expect(stepUpNext(null)).toBe("/laporan");
  });
});
