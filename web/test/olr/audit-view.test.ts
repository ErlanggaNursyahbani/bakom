import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/auth/capabilities";

// POST /api/olr/actions/audit-view: the entries OLR pages write when shown (GET payloads never audit).
const auth = vi.hoisted(() => ({ user: null as null | { id: string; role: Role } }));
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return { can, getApiUser: async () => auth.user };
});
const audit = vi.hoisted(() => ({ auditView: vi.fn(async () => {}), writeAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/audit", () => audit);

const { POST } = await import("@/app/api/olr/actions/audit-view/route");
const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/olr/actions/audit-view", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));

beforeEach(() => {
  auth.user = { id: "u1", role: "super_admin" };
  vi.clearAllMocks();
});

describe("audit-view", () => {
  it("401 without a session", async () => {
    auth.user = null;
    expect((await post({ page: "/kl" })).status).toBe(401);
    expect(audit.auditView).not.toHaveBeenCalled();
  });

  it("writes a page view with scalar and one-level meta", async () => {
    const meta = { filters: { actor: null, action: "auth.*" }, page: 2, analisis: true };
    expect((await post({ page: "/admin/log", meta })).status).toBe(200);
    expect(audit.auditView).toHaveBeenCalledWith("u1", "/admin/log", meta);
  });

  it("writes actor.profile like isu/page.tsx", async () => {
    expect((await post({ action: "actor.profile", targetId: "a1", meta: { d: "2026-10-27", result: "found" } })).status).toBe(200);
    expect(audit.writeAudit).toHaveBeenCalledWith({
      actorId: "u1",
      action: "actor.profile",
      targetType: "actor",
      targetId: "a1",
      meta: { d: "2026-10-27", result: "found" },
    });
  });

  it("rejects other actions, bad paths and deep meta", async () => {
    for (const body of [
      { action: "user.create", targetId: null, meta: {} },
      { page: "https://x" },
      { page: "/kl", meta: { a: { b: { c: 1 } } } },
    ])
      expect((await post(body)).status).toBe(400);
    expect(audit.auditView).not.toHaveBeenCalled();
    expect(audit.writeAudit).not.toHaveBeenCalled();
  });

  it("404 for actor.profile without profiling_aktor", async () => {
    auth.user = { id: "u2", role: "viewer" };
    expect((await post({ action: "actor.profile", targetId: null, meta: { d: "2026-10-27", result: "none" } })).status).toBe(404);
    expect(audit.writeAudit).not.toHaveBeenCalled();
  });
});
