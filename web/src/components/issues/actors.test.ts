import { describe, expect, it } from "vitest";
import { stanceByCluster, stanceOf } from "./actors";

describe("stanceOf", () => {
  it("picks the group with strictly the most statements", () => {
    expect(stanceOf({ kontra: 2, netral: 1, pro: 1 })).toBe("kontra");
    expect(stanceOf({ kontra: 0, netral: 1, pro: 3 })).toBe("pro");
    expect(stanceOf({ kontra: 0, netral: 2, pro: 1 })).toBe("netral");
  });

  it("counts a tie as netral/campuran", () => {
    expect(stanceOf({ kontra: 1, netral: 0, pro: 1 })).toBe("netral");
    expect(stanceOf({ kontra: 0, netral: 1, pro: 1 })).toBe("netral");
  });
});

describe("stanceByCluster", () => {
  it("counts statements per cluster, largest first, skipping unclustered", () => {
    const out = stanceByCluster([
      { cluster: "status-karhutla", alignment: "sejalan" },
      { cluster: "status-karhutla", alignment: "menekan" },
      { cluster: "penegakan-hukum", alignment: "perlu_diselaraskan" },
      { cluster: null, alignment: "menekan" },
    ]);
    expect(out).toEqual([
      { cluster: "status-karhutla", label: "Status karhutla", counts: { kontra: 1, netral: 0, pro: 1 }, total: 2 },
      { cluster: "penegakan-hukum", label: "Penegakan hukum", counts: { kontra: 0, netral: 1, pro: 0 }, total: 1 },
    ]);
  });
});
