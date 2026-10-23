import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/capabilities";
import {
  attachment,
  canReviewDaily,
  canSeeDaily,
  canWithdrawDaily,
  fmtSize,
  groupByDate,
  isDailyKind,
  visibleStatuses,
  type DailyItem,
} from "./daily";

const item = (kind: DailyItem["kind"], editionDate: string, status: DailyItem["status"] = "published"): DailyItem => ({
  id: 1,
  kind,
  editionDate,
  status,
  filename: "X.pdf",
  sizeBytes: 1,
  narrativeSource: "template",
  createdAt: new Date(0),
  publishedAt: null,
});

describe("daily reports rules", () => {
  it("lets a Viewer see published reports only, every other role all statuses", () => {
    expect(visibleStatuses({ role: "viewer" })).toEqual(["published"]);
    expect(canSeeDaily({ role: "viewer" }, "draft")).toBe(false);
    expect(canSeeDaily({ role: "viewer" }, "rejected")).toBe(false);
    for (const role of ROLES.filter((r) => r !== "viewer")) {
      expect(visibleStatuses({ role })).toEqual(["draft", "published", "rejected"]);
    }
  });

  it("lets only the approval capability (Super Admin, Admin) publish or reject", () => {
    expect(ROLES.filter((role) => canReviewDaily({ role }))).toEqual(["super_admin", "admin"]);
  });

  it("lets Analyst and up Tarik a published report", () => {
    expect(ROLES.filter((role) => canWithdrawDaily({ role }))).toEqual(["super_admin", "admin", "analyst"]);
  });

  it("validates the kind from the URL", () => {
    expect(["daily", "media", "mbg"].every(isDailyKind)).toBe(true);
    expect(isDailyKind("media_summary")).toBe(false);
    expect(isDailyKind("__proto__")).toBe(false);
  });

  it("groups rows per date, newest first, one report per kind", () => {
    const days = groupByDate([item("media", "2026-10-19"), item("daily", "2026-10-20"), item("mbg", "2026-10-20", "draft")]);
    expect(days.map((d) => d.date)).toEqual(["2026-10-20", "2026-10-19"]);
    expect(Object.keys(days[0].reports).sort()).toEqual(["daily", "mbg"]);
    expect(days[1].reports.media?.kind).toBe("media");
  });

  it("formats sizes and keeps the download name header-safe", () => {
    expect(fmtSize(300)).toBe("1 KB");
    expect(fmtSize(870_400)).toBe("850 KB");
    expect(fmtSize(1_258_291)).toBe("1,2 MB");
    expect(attachment("Daily_Brief_Bakom_20Okt2026.pdf")).toBe('attachment; filename="Daily_Brief_Bakom_20Okt2026.pdf"');
    expect(attachment('a"\r\nb.pdf')).toBe('attachment; filename="a___b.pdf"');
  });
});
