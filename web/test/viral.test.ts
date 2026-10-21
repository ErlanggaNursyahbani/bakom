import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIRAL_CONFIG,
  computeVm,
  levelOf,
  logNormalize,
  normalizeLevel,
  normalizeTier,
  tierOf,
  vmDelta,
} from "@/lib/viral";

describe("tierOf", () => {
  it("grey ≤ 55 < gold ≤ 72 < red", () => {
    expect(tierOf(55)).toBe("grey");
    expect(tierOf(55.1)).toBe("gold");
    expect(tierOf(72)).toBe("gold");
    expect(tierOf(72.1)).toBe("red");
    expect(tierOf(null)).toBeNull();
  });

  it("respects configured thresholds", () => {
    expect(tierOf(60, { ...DEFAULT_VIRAL_CONFIG, tierGoldMin: 65 })).toBe("grey");
  });
});

describe("levelOf", () => {
  it("Siaga when VM > 72 and kontra ≥ 60%", () => {
    expect(levelOf(73, 60)).toBe("siaga");
    expect(levelOf(72, 70)).toBe("siaga"); // via the mid rule (VM ≥ 60 & kontra ≥ 50)
  });

  it("Siaga when VM ≥ 60 and kontra ≥ 50%", () => {
    expect(levelOf(60, 50)).toBe("siaga");
    expect(levelOf(59.9, 90)).toBe("waspada");
    expect(levelOf(80, 49.9)).toBe("waspada");
  });

  it("returns null without data (never guesses)", () => {
    expect(levelOf(null, 50)).toBeNull();
    expect(levelOf(70, undefined)).toBeNull();
  });
});

describe("VM formula", () => {
  it("0.6 × viral index + 0.4 × momentum + trigger bonus, clamped to 0–100", () => {
    expect(computeVm({ viralIndex: 80, momentum: 50 })).toBe(68);
    expect(computeVm({ viralIndex: 80, momentum: 50, triggerBonus: 5 })).toBe(73);
    expect(computeVm({ viralIndex: 100, momentum: 100, triggerBonus: 20 })).toBe(100);
  });

  it("log-normalizes raw counts", () => {
    expect(logNormalize(0, 1000)).toBe(0);
    expect(logNormalize(1000, 1000)).toBe(100);
    expect(logNormalize(10, 1000)).toBeCloseTo(34.7, 1);
  });

  it("computes deltas only when both editions exist", () => {
    expect(vmDelta(74.2, 61)).toBe(13.2);
    expect(vmDelta(74.2, null)).toBeNull();
  });
});

describe("normalizers", () => {
  it("maps loose seed values", () => {
    expect(normalizeLevel("Siaga (L2)")).toBe("siaga");
    expect(normalizeLevel("L3")).toBe("krisis");
    expect(normalizeTier("Merah")).toBe("red");
    expect(normalizeTier("???")).toBeNull();
  });
});
