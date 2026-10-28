import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Auth paths of the OLR K/L, Media and Org routes: the data builders and org mutations are mocked (no DB).
const current: { user: { id: string; role: Role } | null } = { user: null };
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    can,
    getApiUser: async ({ capability }: { capability?: Capability } = {}) =>
      current.user && can(current.user, capability ?? "lihat_modul") ? current.user : null,
  };
});
const klDetail = vi.fn();
const klProfile = vi.fn();
const mediaCluster = vi.fn();
const assignOrg = vi.fn();
const setOrgStatus = vi.fn();
vi.mock("@/lib/olr/kl", () => ({ klPage: async () => null, klDetail, klProfile }));
vi.mock("@/lib/olr/media", () => ({ mediaPage: async () => null, mediaCluster }));
vi.mock("@/lib/olr/org", () => ({ orgPage: async () => null }));
vi.mock("@/lib/org/mutations", () => ({ assignOrg, setOrgStatus }));

const kl = await import("@/app/api/olr/kl/route");
const klDetailRoute = await import("@/app/api/olr/kl/detail/route");
const klProfileRoute = await import("@/app/api/olr/kl/profile/route");
const media = await import("@/app/api/olr/media/route");
const mediaClusterRoute = await import("@/app/api/olr/media/cluster/route");
const org = await import("@/app/api/olr/org/route");
const orgAssign = await import("@/app/api/olr/actions/org-assign/route");
const orgStatus = await import("@/app/api/olr/actions/org-status/route");

const get = (path: string) => new NextRequest(`http://localhost${path}`);
const post = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeEach(() => {
  current.user = null;
  vi.clearAllMocks();
});

describe("OLR K/L, Media, Org routes", () => {
  it("answer 401 without a session", async () => {
    for (const res of [
      await kl.GET(get("/api/olr/kl")),
      await klDetailRoute.GET(get("/api/olr/kl/detail?item=1")),
      await klProfileRoute.GET(get("/api/olr/kl/profile?slug=x")),
      await media.GET(get("/api/olr/media")),
      await mediaClusterRoute.GET(get("/api/olr/media/cluster?klaster=x")),
      await org.GET(get("/api/olr/org")),
      await orgAssign.POST(post("/api/olr/actions/org-assign", {})),
      await orgStatus.POST(post("/api/olr/actions/org-status", {})),
    ])
      expect(res.status).toBe(401);
    expect(assignOrg).not.toHaveBeenCalled();
    expect(setOrgStatus).not.toHaveBeenCalled();
  });

  it("answer 403 to org mutations without the capability (viewer)", async () => {
    current.user = { id: "u1", role: "viewer" };
    expect((await orgAssign.POST(post("/api/olr/actions/org-assign", {}))).status).toBe(403);
    expect((await orgStatus.POST(post("/api/olr/actions/org-status", {}))).status).toBe(403);
    expect(assignOrg).not.toHaveBeenCalled();
    expect(setOrgStatus).not.toHaveBeenCalled();
    expect((await org.GET(get("/api/olr/org"))).status).toBe(200);
  });

  it("pass the signed-in user and body to the org mutations", async () => {
    current.user = { id: "u2", role: "super_admin" };
    setOrgStatus.mockResolvedValue({ ok: true });
    const body = { editionDate: "2026-10-28", source: "arahan", sourceRef: "1", status: "selesai" };
    const res = await orgStatus.POST(post("/api/olr/actions/org-status", body));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(setOrgStatus).toHaveBeenCalledWith(current.user, body);
  });

  it("answer 404 for an unknown drawer or official", async () => {
    current.user = { id: "u1", role: "viewer" };
    klDetail.mockResolvedValue(null);
    klProfile.mockResolvedValue(null);
    mediaCluster.mockResolvedValue(null);
    expect((await klDetailRoute.GET(get("/api/olr/kl/detail?item=999"))).status).toBe(404);
    expect((await klProfileRoute.GET(get("/api/olr/kl/profile?slug=nope"))).status).toBe(404);
    expect((await mediaClusterRoute.GET(get("/api/olr/media/cluster?klaster=nope"))).status).toBe(404);
    expect(klDetail).toHaveBeenCalledWith("u1", expect.any(Object), "999", null);
  });
});
