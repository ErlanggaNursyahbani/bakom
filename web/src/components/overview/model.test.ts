import { describe, expect, it } from "vitest";
import { arahanCopyText, assignSource, firstSentence, fmtActors, sentimentShares, seriesKpi } from "./model";

const wib = (d: string) => new Date(`${d}T00:00:00+07:00`);

describe("seriesKpi", () => {
  it("takes the point on the edition day and its delta vs the previous point", () => {
    const points = [
      { ts: wib("2026-10-19"), value: 16 },
      { ts: wib("2026-10-20"), value: 11 },
      { ts: wib("2026-10-18"), value: 25 },
    ];
    expect(seriesKpi(points, "2026-10-20")).toEqual({ value: 11, delta: -5, day: "2026-10-20", stale: false });
  });

  it("ignores points after the edition and flags stale data", () => {
    const points = [
      { ts: wib("2026-10-21"), value: 40 },
      { ts: wib("2026-10-18"), value: 25 },
    ];
    expect(seriesKpi(points, "2026-10-20")).toEqual({ value: 25, delta: null, day: "2026-10-18", stale: true });
  });

  it("uses the WIB day, not UTC (00.00 WIB is the previous UTC day)", () => {
    expect(seriesKpi([{ ts: wib("2026-10-20"), value: 1 }], "2026-10-20").day).toBe("2026-10-20");
  });

  it("returns empty when nothing usable", () => {
    expect(seriesKpi([{ ts: wib("2026-10-20"), value: null }], "2026-10-20")).toEqual({
      value: null,
      delta: null,
      day: null,
      stale: false,
    });
  });
});

describe("fmtActors", () => {
  it("fmtActors trims and joins", () => {
    expect(fmtActors(["Mensesneg", " Polri ", ""])).toBe("Mensesneg · Polri");
    expect(fmtActors([])).toBeNull();
    expect(fmtActors(null)).toBeNull();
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

describe("firstSentence", () => {
  it("cuts at the first sentence end and keeps decimals and thousands", () => {
    expect(firstSentence("Investasi Rp3.923 T diberitakan luas. Kalimat kedua.")).toBe("Investasi Rp3.923 T diberitakan luas.");
    expect(firstSentence("IHSG turun 3,64%; asing keluar")).toBe("IHSG turun 3,64%.");
  });

  it("returns the whole text when there is no sentence end", () => {
    expect(firstSentence("  Tanpa titik  ")).toBe("Tanpa titik");
  });
});

describe("arahanCopyText", () => {
  it("numbers each directive with timing in brackets and actors in parentheses", () => {
    expect(
      arahanCopyText([
        { timing: "Pagi ini", action: "Rilis update karhutla", actors: ["Kemenhut", " BNPB "] },
        { timing: null, action: "Briefing media ekonomi", actors: [] },
      ]),
    ).toBe("1. [Pagi ini] Rilis update karhutla (Kemenhut, BNPB)\n2. Briefing media ekonomi");
  });
});

describe("assignSource", () => {
  it("maps the short Daily Brief directive to the matrix's arahan row and everything else to isu", () => {
    expect(assignSource({ product: "daily", kind: "arahan_ringkas" })).toBe("arahan");
    expect(assignSource({ product: "daily", kind: "arahan_isu" })).toBe("isu");
    expect(assignSource({ product: "media_summary", kind: "arahan_ringkas" })).toBe("isu");
  });
});
