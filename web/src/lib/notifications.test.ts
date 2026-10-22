import { describe, expect, it } from "vitest";
import { groupByDay, parseType, relTime, safeLink } from "./notifications";

// 22 Okt 2026, 10.00 WIB
const now = new Date("2026-10-22T03:00:00Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000);

describe("relTime", () => {
  it("formats minutes and hours in Indonesian", () => {
    expect(relTime(ago(0.5), now)).toBe("Baru saja");
    expect(relTime(ago(5), now)).toBe("5 menit lalu");
    expect(relTime(ago(59), now)).toBe("59 menit lalu");
    expect(relTime(ago(60), now)).toBe("1 jam lalu");
    expect(relTime(ago(23 * 60 + 59), now)).toBe("23 jam lalu");
  });

  it("switches to a WIB date after a day, with the year only when it differs", () => {
    expect(relTime(ago(24 * 60), now)).toBe("21 Okt");
    expect(relTime("2026-10-01T18:00:00Z", now)).toBe("2 Okt"); // 01.00 WIB on 2 Okt
    expect(relTime("2025-12-31T00:00:00Z", now)).toBe("31 Des 2025");
  });
});

describe("groupByDay", () => {
  it("splits on the WIB calendar day, not UTC", () => {
    const items = [
      { id: 1, createdAt: "2026-10-21T17:30:00Z" }, // 00.30 WIB 22 Okt: today
      { id: 2, createdAt: "2026-10-21T16:30:00Z" }, // 23.30 WIB 21 Okt: earlier
    ];
    expect(groupByDay(items, now).map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Hari ini", [1]],
      ["Sebelumnya", [2]],
    ]);
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe("guards", () => {
  it("only follows app-relative links", () => {
    expect(safeLink("/isu/mbg?d=2026-10-22")).toBe("/isu/mbg?d=2026-10-22");
    expect(safeLink("//evil.test")).toBeNull();
    expect(safeLink("/\\evil.test")).toBeNull();
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink(null)).toBeNull();
  });

  it("parses the type filter", () => {
    expect(parseType("isu")).toBe("isu");
    expect(parseType("")).toBeNull();
    expect(parseType("admin")).toBeNull();
  });
});
