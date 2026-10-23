import { describe, expect, it } from "vitest";
import { can, canView, parseStatusTab, type WorkflowState } from "./workflow";

const me = { id: "u-1", role: "admin" as const };
const other = "u-2";
const st = (s: Partial<WorkflowState>): WorkflowState => ({ status: "draft", contributorIds: [other], fourEyes: false, ...s });

describe("can", () => {
  it("allows editing and submitting drafts only", () => {
    expect(can("edit", st({}), me).ok).toBe(true);
    expect(can("submit", st({}), me).ok).toBe(true);
    expect(can("edit", st({ status: "in_review" }), me).ok).toBe(false);
    expect(can("edit", st({ status: "published" }), me).ok).toBe(false);
    expect(can("submit", st({ status: "published" }), me).ok).toBe(false);
  });

  it("approves only briefs in review", () => {
    expect(can("approve", st({ status: "draft" }), me).ok).toBe(false);
    expect(can("approve", st({ status: "published" }), me).ok).toBe(false);
    expect(can("approve", st({ status: "in_review" }), me).ok).toBe(true);
  });

  it("4-eyes: no author of any version and no submitter may approve", () => {
    expect(can("approve", st({ status: "in_review", contributorIds: [me.id], fourEyes: false }), me).ok).toBe(true);
    // A wrote v2-v5, B fixed a typo in v6: A is still blocked.
    const blocked = can("approve", st({ status: "in_review", contributorIds: [me.id, other], fourEyes: true }), me);
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.reason).toMatch(/empat mata/);
    expect(can("approve", st({ status: "in_review", contributorIds: [other], fourEyes: true }), me).ok).toBe(true);
  });

  it("requests changes only in review", () => {
    expect(can("request_changes", st({ status: "in_review" }), me).ok).toBe(true);
    expect(can("request_changes", st({ status: "draft" }), me).ok).toBe(false);
  });

  it("checks the tier capability before the status rule", () => {
    const as = (role: "analyst" | "operator" | "viewer") => ({ id: me.id, role });
    const review = st({ status: "in_review" });
    expect(can("edit", st({}), as("operator")).ok).toBe(true);
    expect(can("submit", st({}), as("operator")).ok).toBe(false);
    expect(can("submit", st({}), as("analyst")).ok).toBe(true);
    expect(can("approve", review, as("analyst")).ok).toBe(false);
    expect(can("request_changes", review, as("analyst")).ok).toBe(false);
    const viewer = can("edit", st({}), as("viewer"));
    expect(viewer.ok).toBe(false);
    expect(!viewer.ok && viewer.reason).toMatch(/Peran Anda/);
  });
});

describe("canView", () => {
  const user = { id: me.id, role: "operator" as const };
  it("limits drafts to participants and the tiers that submit drafts", () => {
    expect(canView({ status: "draft", participantIds: [other] }, user)).toBe(false);
    expect(canView({ status: "draft", participantIds: [other] }, { ...user, role: "viewer" })).toBe(false);
    expect(canView({ status: "draft", participantIds: [other, me.id] }, user)).toBe(true);
    expect(canView({ status: "draft", participantIds: [] }, { id: me.id, role: "analyst" })).toBe(true);
    expect(canView({ status: "draft", participantIds: [] }, me)).toBe(true);
  });
  it("opens briefs in review and published to every user", () => {
    expect(canView({ status: "in_review", participantIds: [] }, user)).toBe(true);
    expect(canView({ status: "published", participantIds: [] }, user)).toBe(true);
  });
});

describe("parseStatusTab", () => {
  it("defaults to draft", () => {
    expect(parseStatusTab(undefined)).toBe("draft");
    expect(parseStatusTab("bogus")).toBe("draft");
    expect(parseStatusTab("in_review")).toBe("in_review");
    expect(parseStatusTab("published")).toBe("published");
  });
});
