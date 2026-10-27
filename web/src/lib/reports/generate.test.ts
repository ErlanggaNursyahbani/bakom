import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/capabilities";
import { GENERATE, STAGES, canReviewJob, canSeeJob, canSubmitJob, isGenerateKind, type JobAccess } from "./generate";

const me = { id: "u1", role: "analyst" as const };
const job = (over: Partial<JobAccess> = {}): JobAccess => ({ requestedBy: "u1", status: "done", publication: "private", ...over });

describe("generate laporan rules", () => {
  it("keeps a report private to its requester until it is submitted", () => {
    expect(canSeeJob(me, job())).toBe(true);
    for (const role of ROLES) expect(canSeeJob({ id: "u2", role }, job())).toBe(false);
  });

  it("shows a submitted report to reviewers other than the requester", () => {
    const sent = job({ publication: "in_review" });
    expect(ROLES.filter((role) => canSeeJob({ id: "u2", role }, sent))).toEqual(["super_admin", "admin"]);
    expect(canReviewJob({ id: "u1", role: "admin" }, job({ requestedBy: "u1", publication: "in_review" }))).toBe(false);
  });

  it("shows a published report to every role", () => {
    expect(ROLES.every((role) => canSeeJob({ id: "u2", role }, job({ publication: "published" })))).toBe(true);
  });

  it("lets only the requester submit, once it is done and not already sent", () => {
    expect(canSubmitJob(me, job())).toBe(true);
    expect(canSubmitJob(me, job({ publication: "rejected" }))).toBe(true);
    expect(canSubmitJob(me, job({ publication: "in_review" }))).toBe(false);
    expect(canSubmitJob(me, job({ status: "running" }))).toBe(false);
    expect(canSubmitJob({ id: "u2", role: "admin" }, job())).toBe(false);
  });

  it("validates the kind and keeps the stages in order", () => {
    expect(GENERATE.map((g) => g.kind).every(isGenerateKind)).toBe(true);
    expect(isGenerateKind("daily")).toBe(false);
    expect(STAGES.map((s) => s.until)).toEqual([20, 70, 85, 100]);
  });
});
