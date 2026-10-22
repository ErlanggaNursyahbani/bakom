import { describe, expect, it } from "vitest";
import type { IssueSeries } from "@/lib/queries/range";
import {
  heatStep,
  issuePeriodHeadline,
  mostTinggi,
  periodIssueHref,
  periodMovesTakeaway,
  periodTakeaway,
  reachedTinggi,
  runs,
  topRiser,
  vmByDay,
} from "./period";

const CFG = { tierGoldMin: 55, tierRedMin: 72 };

function series(key: string, p: Partial<IssueSeries> = {}): IssueSeries {
  return {
    key,
    label: key.toUpperCase(),
    points: [],
    latest: { date: "2026-10-22", vm: 50, tier: "grey", level: null },
    avgVm: 50,
    peak: null,
    daysTinggi: 0,
    delta: null,
    ...p,
  };
}

const takeaway = (t: { lead: string; rest: string }) => t.lead + t.rest;

describe("vmByDay", () => {
  it("aligns points to the days and leaves missing days null (never 0)", () => {
    const pts = [
      { date: "2026-10-16", vm: 60 },
      { date: "2026-10-18", vm: null },
    ];
    expect(vmByDay(pts, ["2026-10-16", "2026-10-17", "2026-10-18"])).toEqual([60, null, null]);
  });
});

describe("heatStep", () => {
  it("splits each tier in two, edges stay in the lower step", () => {
    expect(heatStep(null, CFG)).toBeNull();
    expect(heatStep(0, CFG)).toBe(1);
    expect(heatStep(27.5, CFG)).toBe(1);
    expect(heatStep(40, CFG)).toBe(2);
    expect(heatStep(55, CFG)).toBe(2); // 55 is still Rendah
    expect(heatStep(60, CFG)).toBe(3);
    expect(heatStep(72, CFG)).toBe(4); // 72 is still Sedang
    expect(heatStep(80, CFG)).toBe(5);
    expect(heatStep(100, CFG)).toBe(6);
  });
});

describe("runs", () => {
  it("breaks at gaps and keeps single points", () => {
    expect(runs([1, 2, 3, null, 5])).toEqual([
      [0, 2],
      [4, 4],
    ]);
    expect(runs([null, null])).toEqual([]);
  });
});

describe("period leaders", () => {
  const list = [
    series("a", { daysTinggi: 2, delta: 3 }),
    series("b", { daysTinggi: 4, delta: -2 }),
    series("c", { daysTinggi: 4, delta: 9 }),
    series("d", { delta: null }),
  ];

  it("counts issues that reached Tinggi", () => {
    expect(reachedTinggi(list)).toBe(3);
  });

  it("mostTinggi keeps the first (higher average) on ties", () => {
    expect(mostTinggi(list)?.key).toBe("b");
    expect(mostTinggi([series("x")])).toBeNull();
  });

  it("topRiser only counts rises", () => {
    expect(topRiser(list)?.key).toBe("c");
    expect(topRiser([series("x", { delta: -4 }), series("y", { delta: 0 })])).toBeNull();
  });
});

describe("periodTakeaway", () => {
  it("names the longest-Tinggi issue and the top riser", () => {
    const t = periodTakeaway([series("karhutla", { daysTinggi: 5, delta: 1 }), series("kabinet", { daysTinggi: 1, delta: 12 })], 7);
    expect(t.tone).toBe("negative");
    expect(takeaway(t)).toBe("KARHUTLA paling sering di tier Tinggi selama 7 hari; KABINET naik paling tajam.");
  });

  it("merges the clauses when one issue is both", () => {
    expect(takeaway(periodTakeaway([series("a", { daysTinggi: 2, delta: 5 })], 3))).toBe(
      "A paling sering di tier Tinggi selama 3 hari dan naik paling tajam.",
    );
  });

  it("says nothing rose, or stays silent when no change is computable", () => {
    expect(takeaway(periodTakeaway([series("a", { daysTinggi: 2, delta: -1 })], 3))).toBe(
      "A paling sering di tier Tinggi selama 3 hari; tidak ada isu yang naik.",
    );
    expect(takeaway(periodTakeaway([series("a", { daysTinggi: 1 })], 3))).toBe("A paling sering di tier Tinggi selama 3 hari.");
  });

  it("falls back to the top average when no issue was Tinggi", () => {
    const t = periodTakeaway([series("a", { delta: 4 }), series("b")], 30);
    expect(t.tone).toBeNull();
    expect(takeaway(t)).toBe("A memimpin rata-rata Viral Meter selama 30 hari; tidak ada isu di tier Tinggi, A naik paling tajam.");
  });

  it("has an honest empty sentence", () => {
    expect(takeaway(periodTakeaway([], 7))).toBe("Belum ada data Viral Meter di periode ini.");
    expect(takeaway(periodTakeaway([series("a", { avgVm: null })], 7))).toBe("Belum ada data Viral Meter di periode ini.");
  });
});

describe("periodMovesTakeaway", () => {
  it("names the biggest mover and counts", () => {
    expect(periodMovesTakeaway([series("a", { delta: 3 }), series("b", { delta: -8 }), series("c")], 7)).toBe(
      "B turun paling tajam selama 7 hari; 1 isu naik, 1 turun.",
    );
  });

  it("does not claim movement without two days of data", () => {
    expect(periodMovesTakeaway([series("a")], 3)).toMatch(/belum bisa dihitung/);
    expect(periodMovesTakeaway([series("a", { delta: 0 })], 3)).toBe("Viral Meter semua isu tidak bergerak selama 3 hari.");
  });
});

describe("issuePeriodHeadline", () => {
  it("describes direction and Tinggi without numbers", () => {
    expect(issuePeriodHeadline("Karhutla", { delta: 4, daysTinggi: 2 })).toBe("Karhutla naik selama periode ini dan sempat masuk tier Tinggi.");
    expect(issuePeriodHeadline("Karhutla", { delta: null, daysTinggi: 0 })).toBe(
      "Karhutla tercatat selama periode ini dan tidak pernah masuk tier Tinggi.",
    );
  });
});

describe("periodIssueHref", () => {
  it("keeps only the range params", () => {
    expect(periodIssueHref("mbg", { r: "7d", sort: "vm:desc", tier: "red" })).toBe("/isu/mbg?r=7d");
    expect(periodIssueHref("mbg", { from: "2026-10-15", to: "2026-10-18" })).toBe("/isu/mbg?from=2026-10-15&to=2026-10-18");
  });
});
