import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Auth paths of /api/olr/{isu,isu/[key],program,program/[key]}: 401 without a full session, 404 where the
// server page calls notFound(). The payload builders are stubbed (no DB).
const auth = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("@/lib/auth", () => ({ getApiUser: async () => auth.user }));
vi.mock("@/lib/olr/isu", () => ({
  isuPage: async () => ({ page: null }),
  isuKeyPage: async () => null,
  programPage: async () => ({ mode: "day", date: null }),
  programKeyPage: async (_u: unknown, key: string) => (key === "none" ? "none" : null),
}));

const isu = await import("@/app/api/olr/isu/route");
const isuKey = await import("@/app/api/olr/isu/[key]/route");
const program = await import("@/app/api/olr/program/route");
const programKey = await import("@/app/api/olr/program/[key]/route");

const req = (path: string) => new NextRequest(`http://localhost${path}`);
const params = (key: string) => ({ params: Promise.resolve({ key }) });

describe("OLR isu/program routes", () => {
  beforeEach(() => {
    auth.user = null;
  });

  it("401 without a session", async () => {
    expect((await isu.GET(req("/api/olr/isu"))).status).toBe(401);
    expect((await isuKey.GET(req("/api/olr/isu/x"), params("x"))).status).toBe(401);
    expect((await program.GET(req("/api/olr/program"))).status).toBe(401);
    expect((await programKey.GET(req("/api/olr/program/x"), params("x"))).status).toBe(401);
  });

  it("404 for an unknown issue or program, 200 otherwise", async () => {
    auth.user = { id: "u1" };
    expect((await isuKey.GET(req("/api/olr/isu/x"), params("x"))).status).toBe(404);
    expect((await programKey.GET(req("/api/olr/program/x"), params("x"))).status).toBe(404);
    const none = await programKey.GET(req("/api/olr/program/none"), params("none"));
    expect(none.status).toBe(200);
    expect(await none.json()).toEqual({ none: true });
    expect((await isu.GET(req("/api/olr/isu"))).status).toBe(200);
    expect((await program.GET(req("/api/olr/program"))).status).toBe(200);
  });
});
