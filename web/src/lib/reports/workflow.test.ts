import { describe, expect, it } from "vitest";
import { can, parseStatusTab, type WorkflowState } from "./workflow";

const me = "u-1";
const other = "u-2";
const st = (s: Partial<WorkflowState>): WorkflowState => ({ status: "draft", lastEditorId: other, fourEyes: false, ...s });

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

  it("4-eyes: the last editor cannot approve their own version", () => {
    expect(can("approve", st({ status: "in_review", lastEditorId: me, fourEyes: false }), me).ok).toBe(true);
    const blocked = can("approve", st({ status: "in_review", lastEditorId: me, fourEyes: true }), me);
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.reason).toMatch(/empat mata/);
    expect(can("approve", st({ status: "in_review", lastEditorId: other, fourEyes: true }), me).ok).toBe(true);
  });

  it("requests changes only in review", () => {
    expect(can("request_changes", st({ status: "in_review" }), me).ok).toBe(true);
    expect(can("request_changes", st({ status: "draft" }), me).ok).toBe(false);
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
