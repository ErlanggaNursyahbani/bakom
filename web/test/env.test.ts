import { afterEach, describe, expect, it, vi } from "vitest";
import { env, resetEnvCache } from "@/lib/env";

const OK = {
  DATABASE_URL: "postgres://u@localhost/db",
  SESSION_SECRET: "x".repeat(48),
  TOTP_ENC_KEY: Buffer.alloc(32, 1).toString("base64"),
};

function load(vars: Record<string, string | undefined>) {
  vi.unstubAllEnvs();
  for (const k of ["DATABASE_URL", "SESSION_SECRET", "TOTP_ENC_KEY", "COOKIE_SECURE", "PDF_BROWSER_WS_ENDPOINT", "PDF_RENDER_BASE_URL"]) {
    vi.stubEnv(k, vars[k]);
  }
  vi.stubEnv("NODE_ENV", vars.NODE_ENV ?? "test");
  resetEnvCache();
  return env;
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("env (fail fast)", () => {
  it("accepts a complete environment", () => {
    expect(load(OK)().SESSION_SECRET).toBe(OK.SESSION_SECRET);
  });

  it("names every missing or weak secret", () => {
    expect(() => load({})()).toThrow(/DATABASE_URL.*SESSION_SECRET.*TOTP_ENC_KEY/);
    expect(() => load({ ...OK, TOTP_ENC_KEY: "short" })()).toThrow(/TOTP_ENC_KEY/);
  });

  it("refuses COOKIE_SECURE=false in production", () => {
    expect(() => load({ ...OK, NODE_ENV: "production", COOKIE_SECURE: "false" })()).toThrow(/COOKIE_SECURE/);
    expect(load({ ...OK, NODE_ENV: "development", COOKIE_SECURE: "false" })().COOKIE_SECURE).toBe("false");
  });

  it("needs PDF_RENDER_BASE_URL alongside PDF_BROWSER_WS_ENDPOINT", () => {
    expect(() => load({ ...OK, PDF_BROWSER_WS_ENDPOINT: "ws://pdf-renderer:3000/" })()).toThrow(/PDF_RENDER_BASE_URL/);
    expect(load({ ...OK, PDF_BROWSER_WS_ENDPOINT: "ws://pdf-renderer:3000/", PDF_RENDER_BASE_URL: "http://web:3000" })().PDF_RENDER_BASE_URL).toBe("http://web:3000");
  });
});
