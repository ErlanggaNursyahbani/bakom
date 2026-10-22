import { describe, expect, it } from "vitest";
import { editionDayLong, editionLabel, isRunning, runningAsOf, runningEdition, runningNote } from "./running";

const wib = (s: string) => new Date(`${s}+07:00`);
const asOf = wib("2026-10-22T10:05:00");

describe("isRunning", () => {
  it("is running until 07.00 WIB on its own day", () => {
    expect(isRunning("2026-10-23", wib("2026-10-22T10:00:00"))).toBe(true); // dated tomorrow
    expect(isRunning("2026-10-22", wib("2026-10-22T06:59:59"))).toBe(true);
    expect(isRunning("2026-10-22", wib("2026-10-22T07:00:00"))).toBe(false); // frozen
    expect(isRunning("2026-10-21", wib("2026-10-22T10:00:00"))).toBe(false);
  });
});

describe("runningEdition", () => {
  const eds = [
    { date: "2026-10-23", asOf },
    { date: "2026-10-22", asOf: null },
  ];
  it("returns the newest edition while it runs", () => {
    expect(runningEdition(eds, wib("2026-10-22T10:00:00"))).toEqual({ date: "2026-10-23", asOf });
  });
  it("returns null once the newest edition froze, or with no editions", () => {
    expect(runningEdition(eds, wib("2026-10-23T07:00:00"))).toBeNull();
    expect(runningEdition([], wib("2026-10-22T10:00:00"))).toBeNull();
  });
});

describe("labels", () => {
  const r = { date: "2026-10-23", asOf };
  it("formats the running edition's as-of and brief note", () => {
    expect(runningAsOf(r)).toBe("data s.d. 10.05 WIB");
    expect(runningAsOf({ ...r, asOf: null })).toBe("data masih masuk");
    expect(runningNote(r)).toBe("menjadi Brief Pagi Jumat, 23 Okt pukul 07.00");
  });
  it("editionLabel says berjalan only for the running edition", () => {
    expect(editionLabel("2026-10-23", r)).toBe("edisi berjalan (s.d. 10.05 WIB)");
    expect(editionLabel("2026-10-23", r, true)).toBe("Edisi berjalan (s.d. 10.05 WIB)");
    expect(editionLabel("2026-10-22", r)).toBe("edisi 22 Okt 2026");
    expect(editionLabel("2026-10-23", null, true)).toBe("Edisi 23 Okt 2026");
    expect(editionLabel("2026-10-23", { ...r, asOf: null })).toBe("edisi berjalan");
  });
  it("editionDayLong keeps the long date for frozen editions", () => {
    expect(editionDayLong("2026-10-23", r)).toBe("edisi berjalan (s.d. 10.05 WIB)");
    expect(editionDayLong("2026-10-22", r)).toBe("Kamis, 22 Oktober 2026");
  });
});
