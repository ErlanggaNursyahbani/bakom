import { describe, expect, it } from "vitest";
import { addMonths, keyTarget, monthGrid } from "./DatePicker";

describe("monthGrid (Monday first)", () => {
  it("lays out Oktober 2026: starts on Thursday, 31 days, 5 weeks", () => {
    const g = monthGrid("2026-10");
    expect(g).toHaveLength(5);
    expect(g[0]).toEqual([null, null, null, "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
    expect(g[4]).toEqual(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", null]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
  it("handles a month starting on Monday and a leap February", () => {
    expect(monthGrid("2027-02")[0][0]).toBe("2027-02-01"); // 1 Feb 2027 is a Monday
    expect(monthGrid("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });
  it("adds months across year ends", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
});

describe("keyTarget (skips days without an edition)", () => {
  // Gap on 17–19 Okt, one September edition, latest 22 Okt.
  const enabled = ["2026-09-30", "2026-10-15", "2026-10-16", "2026-10-20", "2026-10-21", "2026-10-22"];

  it("moves to the adjacent enabled day with left/right", () => {
    expect(keyTarget("ArrowLeft", "2026-10-21", enabled)).toBe("2026-10-20");
    expect(keyTarget("ArrowLeft", "2026-10-20", enabled)).toBe("2026-10-16");
    expect(keyTarget("ArrowRight", "2026-10-16", enabled)).toBe("2026-10-20");
  });
  it("stays put at the ends of the data", () => {
    expect(keyTarget("ArrowRight", "2026-10-22", enabled)).toBeNull();
    expect(keyTarget("ArrowLeft", "2026-09-30", enabled)).toBeNull();
  });
  it("moves by weeks with up/down, skipping disabled weeks", () => {
    expect(keyTarget("ArrowUp", "2026-10-22", enabled)).toBe("2026-10-15");
    expect(keyTarget("ArrowDown", "2026-10-15", enabled)).toBe("2026-10-22");
    expect(keyTarget("ArrowUp", "2026-10-20", enabled)).toBeNull(); // 13 Okt, 6 Okt, 29 Sep: none enabled
  });
  it("Home/End go to the first/last enabled day of the week", () => {
    expect(keyTarget("Home", "2026-10-22", enabled)).toBe("2026-10-20");
    expect(keyTarget("End", "2026-10-20", enabled)).toBe("2026-10-22");
    expect(keyTarget("End", "2026-10-15", enabled)).toBe("2026-10-16");
  });
  it("PageUp/PageDown go to the enabled day nearest the same date a month away", () => {
    expect(keyTarget("PageUp", "2026-10-22", enabled)).toBe("2026-09-30");
    expect(keyTarget("PageDown", "2026-09-30", enabled)).toBe("2026-10-22"); // nearest to 30 Okt
    expect(keyTarget("PageDown", "2026-10-22", enabled)).toBeNull();
  });
  it("ignores other keys", () => {
    expect(keyTarget("a", "2026-10-22", enabled)).toBeNull();
  });
});
