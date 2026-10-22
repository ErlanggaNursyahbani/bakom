import { afterEach, describe, expect, it, vi } from "vitest";
import { demoNoLogin } from "./demo";

describe("demoNoLogin", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is off unless the flag is exactly 1", () => {
    vi.stubEnv("APP_URL", "http://127.0.0.1:3800");
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "true");
    expect(demoNoLogin()).toBe(false);
  });

  it("is on for a local APP_URL", () => {
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "1");
    for (const url of ["http://localhost:3800", "http://127.0.0.1:3800", "http://[::1]:3800"]) {
      vi.stubEnv("APP_URL", url);
      expect(demoNoLogin()).toBe(true);
    }
  });

  it("refuses a non-local or missing APP_URL", () => {
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "1");
    vi.stubEnv("APP_URL", "https://comint.bakom.go.id");
    expect(demoNoLogin()).toBe(false);
    vi.stubEnv("APP_URL", "");
    expect(demoNoLogin()).toBe(false);
  });

  it("opens on any host only with the explicit public flag too", () => {
    vi.stubEnv("APP_URL", "https://bakom-comint.vercel.app");
    vi.stubEnv("BAKOM_DEMO_PUBLIC", "1");
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "1");
    expect(demoNoLogin()).toBe(true);
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "");
    expect(demoNoLogin()).toBe(false);
  });
});
