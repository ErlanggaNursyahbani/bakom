import { describe, expect, it } from "vitest";
import { DEFAULT_SORT, filterIssues, nextSort, pickLevel, sortIssues, type PickIssue } from "./issue-picker";

const row = (p: Partial<PickIssue> & { key: string }): PickIssue => ({
  name: p.key,
  shortName: null,
  vm: null,
  delta: null,
  level: null,
  kontraPct: null,
  responsibleKl: [],
  articles: 0,
  ...p,
});

const rows = [
  row({ key: "a", name: "Harga Beras", vm: 70.6, delta: 2.1, level: "siaga", kontraPct: 62, articles: 40, responsibleKl: ["Kementan", "Bulog"] }),
  row({ key: "b", name: "Sawít Ekspor", vm: 55, delta: -4, level: null, kontraPct: 20, articles: 12 }),
  row({ key: "c", name: "Banjir Jakarta", vm: null, delta: null, level: null, kontraPct: null, articles: 3, shortName: "Banjir DKI" }),
  row({ key: "d", name: "Anggaran MBG", vm: 70.6, delta: 0, level: "waspada", kontraPct: 45, articles: 40 }),
];
const keys = (r: PickIssue[]) => r.map((x) => x.key);

describe("filterIssues", () => {
  it("returns everything for a blank query", () => {
    expect(keys(filterIssues(rows, "  "))).toEqual(["a", "b", "c", "d"]);
  });
  it("matches name, short name and K/L, ignoring case and diacritics", () => {
    expect(keys(filterIssues(rows, "sawit"))).toEqual(["b"]);
    expect(keys(filterIssues(rows, "dki"))).toEqual(["c"]);
    expect(keys(filterIssues(rows, "BULOG"))).toEqual(["a"]);
  });
  it("needs every word", () => {
    expect(keys(filterIssues(rows, "harga kementan"))).toEqual(["a"]);
    expect(keys(filterIssues(rows, "harga banjir"))).toEqual([]);
  });
});

describe("sortIssues", () => {
  it("defaults to VM high-to-low, missing last, ties by name", () => {
    expect(keys(sortIssues(rows, DEFAULT_SORT))).toEqual(["d", "a", "b", "c"]);
  });
  it("keeps missing values last when ascending", () => {
    expect(keys(sortIssues(rows, { key: "vm", dir: "asc" }))).toEqual(["b", "d", "a", "c"]);
    expect(keys(sortIssues(rows, { key: "delta", dir: "asc" }))).toEqual(["b", "d", "a", "c"]);
  });
  it("ranks levels krisis > siaga > waspada > pantau, unmeasured last", () => {
    expect(keys(sortIssues(rows, { key: "level", dir: "desc" }))).toEqual(["a", "d", "b", "c"]);
  });
  it("sorts names in Indonesian collation and counts numerically", () => {
    expect(keys(sortIssues(rows, { key: "name", dir: "asc" }))).toEqual(["d", "c", "a", "b"]);
    expect(keys(sortIssues(rows, { key: "articles", dir: "desc" }))).toEqual(["d", "a", "b", "c"]);
  });
  it("does not mutate its input", () => {
    const copy = [...rows];
    sortIssues(rows, { key: "name", dir: "asc" });
    expect(rows).toEqual(copy);
  });
});

describe("nextSort / pickLevel", () => {
  it("flips the active column and starts a new one high-to-low (names A–Z)", () => {
    expect(nextSort(DEFAULT_SORT, "vm")).toEqual({ key: "vm", dir: "asc" });
    expect(nextSort(DEFAULT_SORT, "articles")).toEqual({ key: "articles", dir: "desc" });
    expect(nextSort(DEFAULT_SORT, "name")).toEqual({ key: "name", dir: "asc" });
  });
  it("reads a measured issue without a level as Pantau", () => {
    expect(pickLevel({ level: null, kontraPct: 20 })).toBe("pantau");
    expect(pickLevel({ level: null, kontraPct: null })).toBeNull();
    expect(pickLevel({ level: "siaga", kontraPct: null })).toBe("siaga");
  });
});
