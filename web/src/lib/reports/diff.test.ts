import { describe, expect, it } from "vitest";
import { diffSections, diffStats, diffWords, type DiffSegment } from "./diff";

const side = (segs: DiffSegment[], keep: "add" | "del") =>
  segs
    .filter((s) => s.op === "eq" || s.op === keep)
    .map((s) => s.text)
    .join("");

describe("diffWords", () => {
  it("returns one equal segment for identical text", () => {
    expect(diffWords("sama saja", "sama saja")).toEqual([{ op: "eq", text: "sama saja" }]);
  });

  it("marks changed words only", () => {
    expect(diffWords("Karhutla naik ke Siaga", "Karhutla turun ke Waspada")).toEqual([
      { op: "eq", text: "Karhutla " },
      { op: "del", text: "naik" },
      { op: "add", text: "turun" },
      { op: "eq", text: " ke " },
      { op: "del", text: "Siaga" },
      { op: "add", text: "Waspada" },
    ]);
  });

  it("reproduces both sides exactly", () => {
    const a = "IHSG/MSCI naik ke posisi kedua (89,0, Siaga) setelah IHSG turun.\n\n- satu\n- dua";
    const b = "IHSG/MSCI tetap di posisi kedua (89,0, Siaga).\n\n- satu\n- tiga\n- dua";
    const d = diffWords(a, b);
    expect(side(d, "del")).toBe(a);
    expect(side(d, "add")).toBe(b);
  });

  it("handles empty sides", () => {
    expect(diffWords("", "baru")).toEqual([{ op: "add", text: "baru" }]);
    expect(diffWords("lama", "")).toEqual([{ op: "del", text: "lama" }]);
    expect(diffWords("", "")).toEqual([]);
  });

  it("falls back to replace-all for huge rewrites but stays correct", () => {
    const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join(" ");
    const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join(" ");
    const d = diffWords(a, b);
    expect(side(d, "del")).toBe(a);
    expect(side(d, "add")).toBe(b);
  });
});

describe("diffSections", () => {
  const v1 = [
    { key: "a", heading: "Ringkasan", body_md: "satu dua" },
    { key: "b", heading: "Hapus", body_md: "x" },
  ];
  const v2 = [
    { key: "a", heading: "Ringkasan", body_md: "satu tiga" },
    { key: "c", heading: "Baru", body_md: "y z" },
  ];

  it("matches sections by key and classifies them", () => {
    const d = diffSections(v1, v2);
    expect(d.map((s) => [s.key, s.status])).toEqual([
      ["a", "changed"],
      ["c", "added"],
      ["b", "removed"],
    ]);
    expect(diffSections(v1, v1).every((s) => s.status === "same")).toBe(true);
  });

  it("counts added and removed words", () => {
    // a: -dua +tiga ; c: +Baru +y +z ; b: -Hapus -x
    expect(diffStats(diffSections(v1, v2))).toEqual({ added: 4, removed: 3 });
  });
});
