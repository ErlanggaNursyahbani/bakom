import { describe, expect, it } from "vitest";
import { DEFAULT_VIRAL_CALIBRATION, DEFAULT_VIRAL_CONFIG, computeVm, levelOf } from "@/lib/viral";
import { formulaText, levelRules, parseVmExample, tierBands } from "./model";

describe("levelRules", () => {
  it("writes the Siaga rule with the live thresholds", () => {
    const siaga = levelRules({ ...DEFAULT_VIRAL_CONFIG, siagaVmHigh: 80 }).find((r) => r.level === "siaga")!;
    expect(siaga.when).toBe("VM di atas 80 dengan kontra minimal 60%, atau VM minimal 60 dengan kontra minimal 50%.");
  });

  it("matches levelOf at the written boundaries", () => {
    expect(levelOf(72.1, 60)).toBe("siaga");
    expect(levelOf(60, 50)).toBe("siaga");
    expect(levelOf(59.9, 59)).toBe("waspada");
  });
});

describe("tierBands", () => {
  it("uses the tier thresholds", () => {
    expect(tierBands(DEFAULT_VIRAL_CONFIG).map((b) => b.range)).toEqual(["0–55", "di atas 55 s.d. 72", "di atas 72"]);
  });
});

describe("formulaText", () => {
  it("prints the calibration in id-ID numbers", () => {
    expect(formulaText(DEFAULT_VIRAL_CALIBRATION)).toBe(
      "VM = 17,7 + 82,4 × (0,50 × indeks viral + 0,50 × momentum) / 100 + bonus pemicu",
    );
  });
});

describe("parseVmExample", () => {
  const provenance = {
    refs: { reach: [0.0354, 0.1671], share: [0.0132, 0.1115] },
    reach: 0.1828,
    share: 0.152,
    outlets: 100,
    articles: 329,
    baseline: 209.5,
    momentum: 66.2,
    viral_index: 100,
    trigger_bonus: 0,
    momentum_basis: "feeds",
    calibration_version: 1,
  };

  it("reads the stored components and rescales them", () => {
    const ex = parseVmExample(provenance)!;
    expect(ex.shareScore).toBe(100);
    expect(ex.reachScore).toBe(100);
    expect(computeVm({ viralIndex: ex.viralIndex, momentum: ex.momentum, triggerBonus: ex.triggerBonus })).toBe(86.2);
  });

  it("returns null for curated provenance (PDF page)", () => {
    expect(parseVmExample({ pdf: "Daily_Brief.pdf", page: 3 })).toBeNull();
    expect(parseVmExample(null)).toBeNull();
  });
});
