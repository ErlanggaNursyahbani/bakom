import { describe, expect, it } from "vitest";
import {
  fmtDate,
  fmtDateTime,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  parseDateParam,
  scoreNarasi,
  toWibDate,
} from "@/lib/format";

describe("id-ID number formatting", () => {
  it("formats thousands with dots and decimals with commas", () => {
    expect(fmtNumber(18460)).toBe("18.460");
    expect(fmtNumber(91.94)).toBe("91,9");
    expect(fmtPercent(91.9)).toBe("91,9%");
  });

  it("uses a true minus sign and explicit plus for signed values", () => {
    expect(fmtSigned(12.3)).toBe("+12,3");
    expect(fmtSigned(-4)).toBe("−4,0");
    expect(fmtSigned(0)).toBe("0,0");
  });

  it("returns a dash for missing values instead of inventing a number", () => {
    expect(fmtNumber(null)).toBe("—");
    expect(fmtPercent(undefined)).toBe("—");
    expect(fmtNumber(Number.NaN, { fallback: "Belum ada data" })).toBe("Belum ada data");
  });

  it("computes Score Narasi as %positif − %negatif", () => {
    expect(scoreNarasi(40.5, 28.2)).toBe(12.3);
    expect(scoreNarasi(null, 10)).toBeNull();
  });
});

describe("WIB dates", () => {
  it("renders UTC instants in Asia/Jakarta", () => {
    // 2026-10-20 00:30 UTC is 07.30 WIB the same day
    expect(fmtDateTime(new Date("2026-10-20T00:30:00Z"))).toBe("20 Okt 2026, 07.30 WIB");
    // 2026-10-19 18:00 UTC is already 20 Oct in Jakarta
    expect(toWibDate(new Date("2026-10-19T18:00:00Z"))).toBe("2026-10-20");
  });

  it("treats bare dates as WIB calendar days", () => {
    expect(fmtDate("2026-10-20")).toBe("20 Okt 2026");
    expect(fmtDate("2026-10-20", "EEEE, d MMMM yyyy")).toBe("Selasa, 20 Oktober 2026");
  });

  it("validates ?d= params", () => {
    expect(parseDateParam("2026-10-20")).toBe("2026-10-20");
    expect(parseDateParam(["2026-10-20", "x"])).toBe("2026-10-20");
    expect(parseDateParam("2026-02-30")).toBeNull();
    expect(parseDateParam("20-10-2026")).toBeNull();
    expect(parseDateParam(undefined)).toBeNull();
  });
});
