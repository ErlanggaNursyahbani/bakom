import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Role } from "@/lib/auth/capabilities";

// OLR /laporan JSON routes: auth paths (401 / 404 like requireCapability / 400) and that each op reaches the shared
// logic with the session user. The logic itself (brief-ops, job-ops) is covered by test/int/{reports,daily-reports}.

const current: { user: { id: string; role: Role; email: string } | null } = { user: null };
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    can,
    getApiUser: async () => current.user,
    getSession: async () => (current.user ? { user: current.user } : null),
  };
});

const ok = { ok: true } as const;
const ops = {
  saveBrief: vi.fn(async () => ok),
  submitBrief: vi.fn(async () => ok),
  approveBrief: vi.fn(async () => ok),
  requestChanges: vi.fn(async () => ok),
  quickDraftHref: vi.fn(async () => "/laporan/q"),
  topicDraftHref: vi.fn(async () => "/laporan/t"),
  periodDraftHref: vi.fn(async () => "/laporan/p"),
  stepUp: vi.fn(async () => ({ next: "/api/laporan/x/pdf" })),
  generateReportHref: vi.fn(async () => "/laporan?d=2026-10-28&laporan=1#generate"),
  reportJobState: vi.fn(async () => ({ status: "running", stage: "data", progress: 10, error: null })),
  submitReportJob: vi.fn(async () => ok),
  reviewReportJob: vi.fn(async () => ok),
  reviewDaily: vi.fn(async () => ok),
  withdrawDaily: vi.fn(async () => ok),
};
vi.mock("@/lib/reports/brief-ops", () => ops);
vi.mock("@/lib/reports/job-ops", () => ops);
vi.mock("@/lib/olr/laporan", async (orig) => ({
  ...(await orig<typeof import("@/lib/olr/laporan")>()),
  laporanPage: vi.fn(async () => ({ rows: [] })),
  laporanBrief: vi.fn(async (_u: unknown, id: string) => (id === "ada" ? { brief: { id } } : null)),
}));

const brief = await import("@/app/api/olr/actions/laporan-brief/route");
const draft = await import("@/app/api/olr/actions/laporan-draft/route");
const generate = await import("@/app/api/olr/actions/laporan-generate/route");
const job = await import("@/app/api/olr/actions/laporan-job/route");
const daily = await import("@/app/api/olr/actions/laporan-daily/route");
const stepUp = await import("@/app/api/olr/actions/laporan-step-up/route");
const page = await import("@/app/api/olr/laporan/route");
const detail = await import("@/app/api/olr/laporan/[id]/route");
const verifikasi = await import("@/app/api/olr/laporan/verifikasi/route");

const as = (role: Role | null) => (current.user = role && { id: `u-${role}`, role, email: `${role}@bakom.test` });
const post = (body: unknown) =>
  new NextRequest("http://localhost/x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } });
const get = (path: string) => new NextRequest(`http://localhost${path}`);

beforeEach(() => {
  vi.clearAllMocks();
  as(null);
});

describe("OLR /laporan routes", () => {
  it("answer 401 without a full session", async () => {
    for (const r of [
      await brief.POST(post({ op: "submit", briefId: "x" })),
      await draft.POST(post({ kind: "quick", form: {} })),
      await generate.POST(post({})),
      await job.POST(post({ op: "state", id: 1 })),
      await daily.POST(post({ op: "publish", id: 1 })),
      await stepUp.POST(post({ next: "/laporan", code: "123456" })),
      await page.GET(get("/api/olr/laporan")),
      await detail.GET(get("/api/olr/laporan/ada"), { params: Promise.resolve({ id: "ada" }) }),
      await verifikasi.GET(get("/api/olr/laporan/verifikasi")),
    ])
      expect(r.status).toBe(401);
    expect(Object.values(ops).every((f) => f.mock.calls.length === 0)).toBe(true);
  });

  it("answer 404 where the server action would requireCapability (viewer)", async () => {
    as("viewer");
    expect((await draft.POST(post({ kind: "quick", form: { jenis: "daily", d: "2026-10-28" } }))).status).toBe(404);
    expect((await generate.POST(post({ jenis: "daily_lite", d: "2026-10-28" }))).status).toBe(404);
    expect((await job.POST(post({ op: "submit", id: 1 }))).status).toBe(404);
    expect((await job.POST(post({ op: "publish", id: 1 }))).status).toBe(404);
    expect((await daily.POST(post({ op: "publish", id: 1 }))).status).toBe(404);
    expect((await daily.POST(post({ op: "withdraw", id: 1 }))).status).toBe(404);
    expect(ops.quickDraftHref).not.toHaveBeenCalled();
    expect(ops.generateReportHref).not.toHaveBeenCalled();
    expect(ops.reviewDaily).not.toHaveBeenCalled();
    // Reading stays open to every role, as on the server page.
    expect((await job.POST(post({ op: "state", id: 1 }))).status).toBe(200);
    expect((await page.GET(get("/api/olr/laporan"))).status).toBe(200);
  });

  it("reject malformed bodies with 400", async () => {
    as("admin");
    expect((await brief.POST(post("{"))).status).toBe(400);
    expect((await brief.POST(post({ op: "delete", briefId: "x" }))).status).toBe(400);
    expect((await job.POST(post({ op: "state", id: "1" }))).status).toBe(400);
    expect((await daily.POST(post({ op: "publish" }))).status).toBe(400);
  });

  it("pass the session user and input to the shared logic", async () => {
    as("admin");
    const save = await brief.POST(post({ op: "save", input: { briefId: "b", autosave: true } }));
    expect(await save.json()).toEqual(ok);
    expect(ops.saveBrief).toHaveBeenCalledWith(current.user, { briefId: "b", autosave: true });
    await brief.POST(post({ op: "request_changes", briefId: "b", comment: "ubah" }));
    expect(ops.requestChanges).toHaveBeenCalledWith(current.user, "b", "ubah");

    const q = await draft.POST(post({ kind: "quick", form: { jenis: "flash", d: "2026-10-28", isu: "mbg" } }));
    expect(await q.json()).toEqual({ href: "/laporan/q" });
    expect(ops.quickDraftHref).toHaveBeenCalledWith(current.user, { jenis: "flash", d: "2026-10-28", isu: "mbg" });

    const g = await generate.POST(post({ jenis: "topik", d: "2026-10-28", topik: "harga cabai" }));
    expect(await g.json()).toEqual({ href: "/laporan?d=2026-10-28&laporan=1#generate" });

    await job.POST(post({ op: "reject", id: 7 }));
    expect(ops.reviewReportJob).toHaveBeenCalledWith(current.user, 7, "rejected");
    expect(await (await job.POST(post({ op: "state", id: 7 }))).json()).toEqual({ state: expect.objectContaining({ progress: 10 }) });

    await daily.POST(post({ op: "withdraw", id: 3 }));
    expect(ops.withdrawDaily).toHaveBeenCalledWith(current.user, 3);
  });

  it("404 an unknown brief and check ?next= on verifikasi", async () => {
    as("viewer");
    expect((await detail.GET(get("/api/olr/laporan/nope"), { params: Promise.resolve({ id: "nope" }) })).status).toBe(404);
    expect((await detail.GET(get("/api/olr/laporan/ada"), { params: Promise.resolve({ id: "ada" }) })).status).toBe(200);
    const id = "0b7a6f8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
    const v = await verifikasi.GET(get(`/api/olr/laporan/verifikasi?next=${encodeURIComponent(`/api/laporan/${id}/pdf`)}`));
    expect(await v.json()).toEqual({ next: `/api/laporan/${id}/pdf`, back: `/laporan/${id}` });
    const evil = await verifikasi.GET(get(`/api/olr/laporan/verifikasi?next=${encodeURIComponent("https://evil.test/")}`));
    expect(await evil.json()).toEqual({ next: "/laporan", back: "/laporan" });
  });
});
