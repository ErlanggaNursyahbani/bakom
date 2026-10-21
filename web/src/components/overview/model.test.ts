import { describe, expect, it } from "vitest";
import { countDelta, fmtActors, seriesKpi } from "./model";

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

describe("countDelta / fmtActors", () => {
  it("countDelta is null without a previous edition", () => {
    expect(countDelta(5, null)).toBeNull();
    expect(countDelta(5, 3)).toBe(2);
  });

  it("fmtActors trims and joins", () => {
    expect(fmtActors(["Mensesneg", " Polri ", ""])).toBe("Mensesneg · Polri");
    expect(fmtActors([])).toBeNull();
    expect(fmtActors(null)).toBeNull();
  });
});
