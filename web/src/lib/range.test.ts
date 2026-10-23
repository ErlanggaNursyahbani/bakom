import { describe, expect, it } from "vitest";
import {
  coverage,
  fmtCoverage,
  fmtSpan,
  selectedEdition,
  hrefWith,
  rangeDays,
  rangeLabel,
  rangeParams,
  rangeQuery,
  rangeWindow,
  resolveRange,
  shiftRange,
  type RangeState,
} from "./range";

const B = { first: "2026-08-18", latest: "2026-10-22" };
const EDITIONS = ["2026-08-18", "2026-10-20", "2026-10-21", "2026-10-22"];
const sp = (q: string) => new URLSearchParams(q);

describe("resolveRange", () => {
  it("no param = the latest edition (day mode)", () => {
    expect(resolveRange(sp(""), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-22" });
  });
  it("?d keeps an edition day, falls back to the latest otherwise", () => {
    expect(resolveRange(sp("d=2026-10-20"), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-20" });
    expect(resolveRange(sp("d=2026-10-19"), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-22" });
    expect(resolveRange(sp("d=bogus"), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-22" });
  });
  it("?r presets end at the latest edition, or at ?d", () => {
    expect(resolveRange(sp("r=7d"), EDITIONS, B)).toEqual({ mode: "range", from: "2026-10-16", to: "2026-10-22", preset: "7d" });
    expect(resolveRange(sp("r=3d&d=2026-10-21"), EDITIONS, B)).toEqual({
      mode: "range",
      from: "2026-10-19",
      to: "2026-10-21",
      preset: "3d",
    });
    expect(resolveRange(sp("r=30d"), EDITIONS, B)).toMatchObject({ from: "2026-09-23", to: "2026-10-22" });
  });
  it("clamps a preset end into the data and ignores unknown presets", () => {
    expect(resolveRange(sp("r=3d&d=2027-01-01"), EDITIONS, B)).toMatchObject({ to: "2026-10-22" });
    expect(resolveRange(sp("r=9d"), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-22" });
  });
  it("custom ranges are ordered and clamped to [first, latest]; they win over ?r/?d", () => {
    expect(resolveRange(sp("from=2026-10-21&to=2026-10-10&r=7d"), EDITIONS, B)).toEqual({
      mode: "range",
      from: "2026-10-10",
      to: "2026-10-21",
    });
    expect(resolveRange({ from: "2026-01-01", to: ["2026-12-31"] }, EDITIONS, B)).toEqual({
      mode: "range",
      from: B.first,
      to: B.latest,
    });
  });
  it("a half-given custom range is ignored", () => {
    expect(resolveRange(sp("from=2026-10-10"), EDITIONS, B)).toEqual({ mode: "day", date: "2026-10-22" });
  });
});

describe("serialising", () => {
  const cases: [RangeState, Record<string, string>][] = [
    [{ mode: "day", date: "2026-10-22" }, {}],
    [{ mode: "day", date: "2026-10-20" }, { d: "2026-10-20" }],
    [{ mode: "range", from: "2026-10-16", to: "2026-10-22", preset: "7d" }, { r: "7d" }],
    [{ mode: "range", from: "2026-10-14", to: "2026-10-20", preset: "7d" }, { r: "7d", d: "2026-10-20" }],
    [{ mode: "range", from: "2026-10-01", to: "2026-10-22" }, { from: "2026-10-01", to: "2026-10-22" }],
  ];
  it.each(cases)("rangeParams(%j)", (s, want) => {
    expect(rangeParams(s, B.latest)).toEqual(want);
  });
  it("round-trips through resolveRange", () => {
    for (const [s] of cases) {
      const p = new URLSearchParams(rangeParams(s, B.latest));
      const day = s.mode === "day" ? [s.date] : [];
      expect(resolveRange(p, [...EDITIONS, ...day], B)).toEqual(s);
    }
  });
  it("hrefWith replaces the range params and keeps the others", () => {
    const s: RangeState = { mode: "range", from: "2026-10-01", to: "2026-10-05" };
    expect(hrefWith("/isu", sp("d=2026-10-20&r=3d&tab=x"), s, B.latest)).toBe("/isu?tab=x&from=2026-10-01&to=2026-10-05");
    expect(hrefWith("/isu", { sort: "vm:desc", d: "2026-10-20" }, { mode: "day", date: B.latest }, B.latest)).toBe(
      "/isu?sort=vm%3Adesc",
    );
    expect(hrefWith("/", sp(""), { mode: "day", date: B.latest }, B.latest)).toBe("/");
  });
  it("rangeQuery keeps only the range params", () => {
    expect(rangeQuery(sp("tab=a&r=7d&d=2026-10-20"))).toBe("?d=2026-10-20&r=7d");
    expect(rangeQuery(sp("tab=a"))).toBe("");
  });
});

describe("days and coverage", () => {
  it("lists every day inclusive, across months", () => {
    expect(rangeDays({ from: "2026-09-29", to: "2026-10-02" })).toEqual(["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
    expect(rangeDays({ from: "2026-10-22", to: "2026-10-22" })).toEqual(["2026-10-22"]);
  });
  it("counts only days inside the span that have data", () => {
    const c = coverage(EDITIONS, { from: "2026-10-16", to: "2026-10-22" });
    expect(c).toEqual({ available: 3, total: 7 });
    expect(fmtCoverage(c)).toBe("Data tersedia 3 dari 7 hari");
  });
});

describe("shiftRange", () => {
  it("moves a preset by its length, keeping the end inside the data", () => {
    const s = { mode: "range", from: "2026-10-16", to: "2026-10-22", preset: "7d" } as const;
    expect(shiftRange(s, -1, B)).toEqual({ ...s, from: "2026-10-09", to: "2026-10-15" });
    expect(shiftRange(s, 1, B)).toBeNull();
    expect(shiftRange({ ...s, from: "2026-08-12", to: "2026-08-18" }, -1, B)).toBeNull();
    expect(shiftRange({ ...s, from: "2026-08-19", to: "2026-08-25" }, -1, B)).toEqual({ ...s, from: "2026-08-12", to: "2026-08-18" });
  });
  it("keeps a custom range inside the bounds", () => {
    const s = { mode: "range", from: "2026-10-18", to: "2026-10-20" } as const;
    expect(shiftRange(s, 1, B)).toEqual({ mode: "range", from: "2026-10-20", to: "2026-10-22" });
    expect(shiftRange({ ...s, from: "2026-08-19", to: "2026-08-21" }, -1, B)).toEqual({
      mode: "range",
      from: "2026-08-18",
      to: "2026-08-20",
    });
  });
});

describe("labels", () => {
  it("formats spans within a month, across months and years", () => {
    expect(fmtSpan("2026-10-16", "2026-10-22")).toBe("16–22 Okt 2026");
    expect(fmtSpan("2026-09-28", "2026-10-04")).toBe("28 Sep – 4 Okt 2026");
    expect(fmtSpan("2026-12-28", "2027-01-03")).toBe("28 Des 2026 – 3 Jan 2027");
  });
  it("labels the trigger", () => {
    expect(rangeLabel({ mode: "day", date: "2026-10-22" })).toBe("Kamis, 22 Okt 2026");
    expect(rangeLabel({ mode: "range", from: "2026-10-16", to: "2026-10-22", preset: "7d" })).toBe("7 hari · 16–22 Okt 2026");
  });
});

describe("rangeWindow", () => {
  const now = new Date("2026-10-22T07:30:00Z");
  it("runs from 07.00 WIB the day before `from` to 07.00 WIB on `to`", () => {
    expect(rangeWindow({ from: "2026-10-16", to: "2026-10-20" }, B.latest, now)).toEqual({
      from: new Date("2026-10-15T00:00:00Z"),
      to: new Date("2026-10-20T00:00:00Z"),
    });
  });
  it("ends now when the span ends at the latest edition", () => {
    expect(rangeWindow({ from: "2026-10-20", to: B.latest }, B.latest, now).to).toBe(now);
  });
});

describe("selectedEdition", () => {
  const dates = ["2026-10-22", "2026-10-20", "2026-10-19"];
  it("follows ?d in day mode and the range end otherwise", () => {
    expect(selectedEdition(new URLSearchParams(""), dates)).toBe("2026-10-22");
    expect(selectedEdition(new URLSearchParams("d=2026-10-19"), dates)).toBe("2026-10-19");
    expect(selectedEdition(new URLSearchParams("from=2026-10-19&to=2026-10-21"), dates)).toBe("2026-10-20");
    expect(selectedEdition(new URLSearchParams("r=3d&d=2026-10-20"), dates)).toBe("2026-10-20");
    expect(selectedEdition(new URLSearchParams(""), [])).toBeNull();
  });
});
