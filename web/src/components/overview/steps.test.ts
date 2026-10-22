import { describe, expect, it } from "vitest";
import { STEPS, parseStep, sentimentShares } from "./steps";

describe("parseStep", () => {
  it("defaults to the executive summary when the param is missing or unknown", () => {
    expect(parseStep(undefined)).toBe("ringkasan");
    expect(parseStep("nope")).toBe("ringkasan");
  });

  it("keeps a known step and takes the first of repeated params", () => {
    expect(parseStep("bukti")).toBe("bukti");
    expect(parseStep(["peta", "media"])).toBe("peta");
  });

  it("lists the eight Daily Brief Lite steps in order", () => {
    expect(STEPS.map((s) => s.value)).toEqual(["ringkasan", "media", "peta", "sentimen", "tabel", "analisis", "meter", "bukti"]);
  });
});

describe("sentimentShares", () => {
  it("returns null when nothing is labelled", () => {
    expect(sentimentShares({ positif: 0, netral: 0, negatif: 0 })).toBeNull();
  });

  it("rounds to whole percents that add up to 100", () => {
    const s = sentimentShares({ positif: 1, netral: 1, negatif: 1 })!;
    expect(s.positif + s.netral + s.negatif).toBe(100);
    expect(s.labelled).toBe(3);
  });

  it("keeps exact shares", () => {
    expect(sentimentShares({ positif: 50, netral: 25, negatif: 25 })).toEqual({ positif: 50, netral: 25, negatif: 25, labelled: 100 });
  });
});
