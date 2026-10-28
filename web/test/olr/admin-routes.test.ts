import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/auth/capabilities";

// Auth, capability and body checks of the Sistem / Profil / Panduan OLR routes: 401 without a full session, 404 where
// the server page or action calls notFound(), 415/400/413 for a body a form could not have sent. The loaders and the
// action logic are stubbed (no DB); the real capability map decides.
interface User {
  id: string;
  role: Role;
  mustChangePassword: boolean;
}
const auth = vi.hoisted(() => ({
  user: null as null | User,
  session: null as null | { tokenHash: string; mfaVerified: boolean; user: User & { mfaEnabled: boolean } },
}));
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    can,
    // getApiUser semantics: no user with a temporary password (lib/auth getApiUser).
    getApiUser: async () => (auth.user && !auth.user.mustChangePassword ? auth.user : null),
    getSession: async () => auth.session,
  };
});
const calls = vi.hoisted(() => [] as { fn: string; user: unknown; form?: Record<string, unknown> }[]);
const stub = (fn: string) => async (user: unknown, form?: FormData) => {
  calls.push({ fn, user, form: form && Object.fromEntries(form) });
  return { ok: true, at: 1 };
};
vi.mock("@/lib/admin/pages", () => ({
  loadKesehatan: async () => ({ page: "kesehatan" }),
  loadLog: async (_u: unknown, sp: unknown) => ({ page: "log", sp }),
  loadPengaturan: async () => ({ page: "pengaturan" }),
  loadPengguna: async (_u: unknown, item: unknown) => ({ page: "pengguna", item: item ?? null }),
  loadProfil: async () => ({ page: "profil" }),
  loadPanduan: async () => ({ page: "panduan" }),
}));
vi.mock("@/lib/admin/user-admin", () => ({
  createUser: stub("createUser"),
  updateUser: stub("updateUser"),
  verifyChain: stub("verifyChain"),
  saveViral: stub("saveViral"),
  saveFourEyes: stub("saveFourEyes"),
  saveSession: stub("saveSession"),
}));
vi.mock("@/lib/admin/profile", () => ({
  changePassword: stub("changePassword"),
  restartMfa: stub("restartMfa"),
  revokeSession: stub("revokeSession"),
  logoutAll: async (s: unknown) => (calls.push({ fn: "logoutAll", user: s }), { redirect: "/login" }),
}));

const kesehatan = await import("@/app/api/olr/admin/kesehatan/route");
const log = await import("@/app/api/olr/admin/log/route");
const pengaturan = await import("@/app/api/olr/admin/pengaturan/route");
const pengguna = await import("@/app/api/olr/admin/pengguna/route");
const profil = await import("@/app/api/olr/profil/route");
const panduan = await import("@/app/api/olr/panduan/route");
const adminAction = await import("@/app/api/olr/actions/admin/[action]/route");
const profilAction = await import("@/app/api/olr/actions/profil/[action]/route");

const get = (path: string) => new NextRequest(`http://localhost${path}`);
const post = (path: string, body: unknown, type = "application/json") =>
  new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const params = (action: string) => ({ params: Promise.resolve({ action }) });
const as = (role: Role, mustChangePassword = false) => {
  auth.user = { id: `u-${role}`, role, mustChangePassword };
  auth.session = { tokenHash: "t", mfaVerified: true, user: { ...auth.user, mfaEnabled: true } };
};
const runAdmin = (action: string, body: unknown = {}, type?: string) =>
  adminAction.POST(post(`/api/olr/actions/admin/${action}`, body, type), params(action));
const runProfil = (action: string, body: unknown = {}, type?: string) =>
  profilAction.POST(post(`/api/olr/actions/profil/${action}`, body, type), params(action));

const GETS = [
  () => kesehatan.GET(get("/api/olr/admin/kesehatan")),
  () => log.GET(get("/api/olr/admin/log")),
  () => pengaturan.GET(get("/api/olr/admin/pengaturan")),
  () => pengguna.GET(get("/api/olr/admin/pengguna")),
];
const ADMIN_ACTIONS = ["create-user", "update-user", "verify-chain", "save-viral", "save-four-eyes", "save-session"];

describe("OLR Sistem / Profil / Panduan routes", () => {
  beforeEach(() => {
    auth.user = null;
    auth.session = null;
    calls.length = 0;
  });

  it("401 without a session, on every page and action", async () => {
    for (const g of GETS) expect((await g()).status).toBe(401);
    expect((await profil.GET(get("/api/olr/profil"))).status).toBe(401);
    expect((await panduan.GET(get("/api/olr/panduan"))).status).toBe(401);
    for (const a of ADMIN_ACTIONS) expect((await runAdmin(a)).status).toBe(401);
    expect((await runProfil("change-password")).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("404 on the Sistem pages and actions for analyst, operator and viewer", async () => {
    for (const role of ["analyst", "operator", "viewer"] as const) {
      as(role);
      for (const g of GETS) expect((await g()).status).toBe(404);
      for (const a of ADMIN_ACTIONS) expect((await runAdmin(a, { email: "x" })).status).toBe(404);
      // Knowledge Management and the own profile stay open.
      expect((await panduan.GET(get("/api/olr/panduan"))).status).toBe(200);
      expect((await profil.GET(get("/api/olr/profil"))).status).toBe(200);
    }
    expect(calls).toEqual([]);
  });

  it("Admin: pages and user management, but settings are read-only (save-* 404)", async () => {
    as("admin");
    for (const g of GETS) expect((await g()).status).toBe(200);
    for (const a of ["save-viral", "save-four-eyes", "save-session"]) expect((await runAdmin(a, {})).status).toBe(404);
    const r = await runAdmin("update-user", { userId: "x", op: "reset_mfa" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(calls).toEqual([{ fn: "updateUser", user: auth.user, form: { userId: "x", op: "reset_mfa" } }]);
  });

  it("Super Admin: every action reaches the shared logic with the form fields", async () => {
    as("super_admin");
    for (const a of ADMIN_ACTIONS) expect((await runAdmin(a, { version: "3" })).status).toBe(200);
    expect(calls.map((c) => c.fn)).toEqual(["createUser", "updateUser", "verifyChain", "saveViral", "saveFourEyes", "saveSession"]);
    expect(calls[3].form).toEqual({ version: "3" });
  });

  it("passes the log filters and the pengguna item to the loaders", async () => {
    as("admin");
    expect(await (await log.GET(get("/api/olr/admin/log?actor=system&page=2"))).json()).toEqual({ page: "log", sp: { actor: "system", page: "2" } });
    expect(await (await pengguna.GET(get("/api/olr/admin/pengguna?item=abc"))).json()).toEqual({ page: "pengguna", item: "abc" });
  });

  it("rejects bodies a same-site form could not send: 415 non-JSON, 400 bad JSON or non-string fields, 413 too large", async () => {
    as("super_admin");
    expect((await runAdmin("create-user", "email=a%40b.c", "application/x-www-form-urlencoded")).status).toBe(415);
    expect((await runAdmin("create-user", "email=a", "text/plain")).status).toBe(415);
    expect((await runAdmin("create-user", "{not json")).status).toBe(400);
    expect((await runAdmin("create-user", [1])).status).toBe(400);
    expect((await runAdmin("create-user", { role: ["admin"] })).status).toBe(400);
    expect((await runAdmin("create-user", { name: "x".repeat(20_000) })).status).toBe(413);
    expect((await runProfil("change-password", "current=x", "multipart/form-data")).status).toBe(415);
    expect(calls).toEqual([]);
  });

  it("404 for an unknown or inherited action name", async () => {
    as("super_admin");
    for (const a of ["nope", "toString", "__proto__", "constructor"]) {
      expect((await runAdmin(a)).status).toBe(404);
      expect((await runProfil(a)).status).toBe(404);
    }
  });

  it("profil: a temporary password is allowed, a session without MFA is not", async () => {
    as("viewer", true);
    expect((await pengguna.GET(get("/api/olr/admin/pengguna"))).status).toBe(401);
    expect((await profil.GET(get("/api/olr/profil"))).status).toBe(200);
    expect((await runProfil("change-password", { current: "a", next: "b", confirm: "b" })).status).toBe(200);
    expect(calls[0]).toMatchObject({ fn: "changePassword", form: { current: "a", next: "b", confirm: "b" } });
    auth.session = { ...auth.session!, mfaVerified: false };
    expect((await profil.GET(get("/api/olr/profil"))).status).toBe(401);
    expect((await runProfil("revoke-session", { ref: "x" })).status).toBe(401);
    auth.session = { ...auth.session!, mfaVerified: true, user: { ...auth.session!.user, mfaEnabled: false } };
    expect((await runProfil("logout-all")).status).toBe(401);
  });

  it("logout-all returns the redirect the server action performs", async () => {
    as("analyst");
    const r = await runProfil("logout-all");
    expect(await r.json()).toEqual({ redirect: "/login" });
  });
});
