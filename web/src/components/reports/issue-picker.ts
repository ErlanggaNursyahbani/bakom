/**
 * Pure logic of the Generate laporan issue picker (IssuePicker.tsx): the row shape, search and sort.
 * No React, no DB: unit-tested in issue-picker.test.ts.
 */
import type { Level } from "@/lib/viral";

/** One issue of the edition as the picker shows it (lib/queries/quick-reports listIssuesOn). */
export interface PickIssue {
  key: string;
  name: string;
  shortName: string | null;
  vm: number | null;
  /** VM − previous VM (printed vm_prev, else the previous edition's); null when either is missing. */
  delta: number | null;
  level: Level | null;
  kontraPct: number | null;
  responsibleKl: string[];
  /** Pipeline articles of the issue in the edition's window. */
  articles: number;
}

/** "pantau" = measured (kontra known) but below Waspada; null = not measured. */
export type PickLevel = Level | "pantau";

export function pickLevel(r: Pick<PickIssue, "level" | "kontraPct">): PickLevel | null {
  return r.level ?? (r.kontraPct !== null ? "pantau" : null);
}

const LEVEL_RANK: Record<PickLevel, number> = { pantau: 0, waspada: 1, siaga: 2, krisis: 3 };

export type SortKey = "name" | "vm" | "delta" | "level" | "articles" | "kontra";
export interface SortState {
  key: SortKey;
  dir: "asc" | "desc";
}
export const DEFAULT_SORT: SortState = { key: "vm", dir: "desc" };

const VALUE: Record<SortKey, (r: PickIssue) => number | string | null> = {
  name: (r) => r.name,
  vm: (r) => r.vm,
  delta: (r) => r.delta,
  level: (r) => {
    const l = pickLevel(r);
    return l === null ? null : LEVEL_RANK[l];
  },
  articles: (r) => r.articles,
  kontra: (r) => r.kontraPct,
};

/** Fold case and diacritics, so "sawit" finds "Sawít" and "KEMENKEU" finds "Kemenkeu". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Issues whose name, short name or responsible K/L contain every word of `query`. */
export function filterIssues(rows: readonly PickIssue[], query: string): PickIssue[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((r) => {
    const hay = fold([r.name, r.shortName ?? "", ...r.responsibleKl].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** Stable sort by `s`; missing values last in both directions, ties by name. */
export function sortIssues(rows: readonly PickIssue[], s: SortState): PickIssue[] {
  const get = VALUE[s.key];
  return [...rows].sort((a, b) => {
    const va = get(a);
    const vb = get(b);
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
    } else if (va !== vb) {
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "id");
      return s.dir === "asc" ? cmp : -cmp;
    }
    return a.name.localeCompare(b.name, "id");
  });
}

/** Header click: the same column flips direction; a new one starts high-to-low (names A–Z). */
export function nextSort(cur: SortState, key: SortKey): SortState {
  if (cur.key === key) return { key, dir: cur.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}
