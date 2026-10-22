import { describe, expect, it } from "vitest";
import {
  collectSources,
  explainChange,
  explainDrivers,
  facetCount,
  filterIssues,
  highestLevel,
  hrefWith,
  isIssueKey,
  isInterimSentiment,
  issueHeadline,
  issueHref,
  issuesMovesTakeaway,
  issuesTakeaway,
  joinId,
  needsAttention,
  parseIssueFilters,
  safeUrl,
  sentimentInterim,
  sentimentPending,
  toIssueRow,
  topIssue,
  type IssueRow,
  type IssueSnapshotRecord,
} from "./model";

function rec(over: Partial<IssueSnapshotRecord> & { key: string }): IssueSnapshotRecord {
  return {
    name: over.key.toUpperCase(),
    shortName: null,
    kind: "issue",
    responsibleKl: [],
    vm: null,
    vmPrev: null,
    prevEditionVm: null,
    tier: null,
    level: null,
    kontraPct: null,
    proPct: null,
    onlineShare: null,
    socialShare: null,
    trigger: null,
    summary: null,
    rank: null,
    provenance: null,
    ...over,
  };
}

const row = (over: Partial<IssueSnapshotRecord> & { key: string }): IssueRow => toIssueRow(rec(over));

describe("toIssueRow", () => {
  it("prefers the printed vm_prev, falls back to the previous edition's VM", () => {
    expect(row({ key: "a", vm: 80, vmPrev: 70, prevEditionVm: 60 })).toMatchObject({ vmBefore: 70, delta: 10 });
    expect(row({ key: "a", vm: 80, prevEditionVm: 82.5 })).toMatchObject({ vmBefore: 82.5, delta: -2.5 });
  });

  it("never invents a delta when no previous VM exists", () => {
    expect(row({ key: "a", vm: 91.9 })).toMatchObject({ vmBefore: null, delta: null });
  });

  it("uses short_name as label when present", () => {
    expect(row({ key: "a", name: "IHSG/MSCI & Danantara", shortName: "IHSG/MSCI" }).label).toBe("IHSG/MSCI");
    expect(row({ key: "a", name: "Karhutla", shortName: "  " }).label).toBe("Karhutla");
  });
});

describe("needsAttention / topIssue", () => {
  const rows = [
    row({ key: "w", vm: 95, level: "waspada" }),
    row({ key: "s1", vm: 70, level: "siaga" }),
    row({ key: "s2", vm: 89, level: "siaga" }),
    row({ key: "k", vm: 50, level: "krisis" }),
    row({ key: "n", vm: 99, level: null }),
  ];

  it("keeps Siaga/Krisis, Krisis first then by VM", () => {
    expect(needsAttention(rows).map((r) => r.key)).toEqual(["k", "s2", "s1"]);
  });

  it("does not mutate its input", () => {
    const copy = [...rows];
    needsAttention(rows);
    expect(rows).toEqual(copy);
  });

  it("topIssue picks the highest VM regardless of level", () => {
    expect(topIssue(rows)?.key).toBe("n");
    expect(topIssue([row({ key: "x" })])).toBeNull();
  });
});

describe("filters", () => {
  const rows = [
    row({ key: "a", level: "siaga", tier: "red", kind: "issue" }),
    row({ key: "b", level: "waspada", tier: "gold", kind: "program" }),
    row({ key: "c", level: null, tier: "grey", kind: "issue" }),
  ];

  it("parses only allowed values", () => {
    expect(parseIssueFilters({ level: "siaga", tier: ["red", "gold"], kind: "drop table" })).toEqual({
      level: "siaga",
      tier: "red",
      kind: null,
    });
  });

  it("filters by level, 'none', tier and kind together", () => {
    expect(filterIssues(rows, { level: "none", tier: null, kind: null }).map((r) => r.key)).toEqual(["c"]);
    expect(filterIssues(rows, { level: null, tier: null, kind: "issue" }).map((r) => r.key)).toEqual(["a", "c"]);
    expect(filterIssues(rows, { level: "siaga", tier: "gold", kind: null })).toEqual([]);
  });

  it("facet counts respect the other active filters", () => {
    const f = { level: null, tier: null, kind: "issue" as const };
    expect(facetCount(rows, f, "level", "siaga")).toBe(1);
    expect(facetCount(rows, f, "level", "waspada")).toBe(0);
    expect(facetCount(rows, f, "kind", "program")).toBe(1);
  });
});

describe("hrefWith / issueHref", () => {
  it("keeps current params, applies the patch, drops empty values", () => {
    expect(hrefWith("/isu", { d: "2026-10-20", sort: ["vm:desc", "x"], item: "a" }, { item: null, level: "siaga" })).toBe(
      "/isu?d=2026-10-20&sort=vm%3Adesc&level=siaga",
    );
    expect(hrefWith("/", {}, { isu: undefined })).toBe("/");
  });

  it("encodes the key and keeps the edition", () => {
    expect(issueHref("mbg", "2026-10-20")).toBe("/isu/mbg?d=2026-10-20");
    expect(issueHref("a b", null)).toBe("/isu/a%20b");
  });
});

describe("sentences", () => {
  it("joinId joins Indonesian-style", () => {
    expect(joinId([])).toBe("");
    expect(joinId(["A"])).toBe("A");
    expect(joinId(["A", "B", "C"])).toBe("A, B dan C");
  });

  it("issuesTakeaway names the leader and counts Siaga", () => {
    const rows = [
      row({ key: "a", shortName: "2 Tahun", vm: 91.9, level: "waspada" }),
      row({ key: "b", vm: 89, level: "siaga" }),
      row({ key: "c", vm: 80.8, level: "siaga" }),
    ];
    expect(issuesTakeaway(rows)).toBe("2 Tahun memimpin Viral Meter; 2 dari 3 isu berstatus Siaga.");
    expect(issuesTakeaway([row({ key: "k", vm: 10, level: "krisis" })])).toBe("K memimpin Viral Meter; 1 isu berstatus Krisis.");
    expect(issuesTakeaway([])).toBe("Belum ada data isu untuk edisi ini.");
  });

  it("issuesMovesTakeaway names the biggest mover, not the leader", () => {
    const rows = [
      row({ key: "a", shortName: "2 Tahun", vm: 91.9, vmPrev: 90.7 }),
      row({ key: "b", shortName: "MBG", vm: 70, vmPrev: 76.5 }),
      row({ key: "c", vm: 60, vmPrev: 58 }),
      row({ key: "d", vm: 50 }),
    ];
    expect(issuesMovesTakeaway(rows)).toBe("MBG turun paling tajam; 2 isu naik, 1 turun sejak edisi sebelumnya.");
    expect(issuesMovesTakeaway([row({ key: "x", vm: 1 })])).toMatch(/belum bisa dihitung/);
  });

  it("issuesTakeaway does not claim 'no Siaga' when no level is stored", () => {
    const rows = [row({ key: "a", shortName: "Karhutla", vm: 76.4, level: null }), row({ key: "b", vm: 70, level: null })];
    expect(issuesTakeaway(rows)).toBe("Karhutla memimpin Viral Meter; level isu menunggu label sentimen.");
    expect(issuesTakeaway([...rows, row({ key: "k", vm: 30, kontraPct: 40 })])).toContain("level isu belum dihitung");
    expect(issuesTakeaway([...rows, row({ key: "c", vm: 40, level: "waspada" })])).toContain("tidak ada isu berstatus Siaga");
  });

  it("issueHeadline has no numbers", () => {
    expect(issueHeadline({ name: "Karhutla", level: "siaga", tier: "gold" })).toBe("Karhutla berstatus Siaga dengan viralitas sedang.");
    expect(issueHeadline({ name: "Kabinet", level: null, tier: "grey" })).toBe("Kabinet: viralitas rendah, belum diberi level.");
  });

  it("explainChange is factual and id-ID formatted", () => {
    expect(explainChange({ vm: 89, vmBefore: 80.5, delta: 8.5, trigger: " IHSG anjlok " })).toEqual({
      direction: "naik",
      movement: "VM naik dari 80,5 di edisi sebelumnya.", // VM and delta are in the KPI above
      trigger: "IHSG anjlok",
    });
    expect(explainChange({ vm: 72, vmBefore: 75, delta: -3, trigger: null }).direction).toBe("turun");
    expect(explainChange({ vm: 72, vmBefore: null, delta: null, trigger: null }).movement).toMatch(/belum tersedia/);
    expect(explainChange({ vm: null, vmBefore: null, delta: null, trigger: null }).direction).toBeNull();
  });
});

describe("evidence helpers", () => {
  it("safeUrl allows only http(s)", () => {
    expect(safeUrl("https://kompas.id/a")).toBe("https://kompas.id/a");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,x")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });

  it("collectSources dedupes and sorts by pdf then page", () => {
    expect(
      collectSources([
        { pdf: "Media_Summary.pdf", page: 6 },
        { pdf: "Daily_Brief.pdf", page: 17 },
        null,
        { pdf: "Daily_Brief.pdf", page: 5 },
        { pdf: "Daily_Brief.pdf", page: 17 },
        {},
      ]),
    ).toEqual(["Daily_Brief.pdf hlm. 5", "Daily_Brief.pdf hlm. 17", "Media_Summary.pdf hlm. 6"]);
  });
});

describe("isIssueKey", () => {
  it("accepts slugs only", () => {
    expect(isIssueKey("ihsg-msci-danantara")).toBe(true);
    expect(isIssueKey("../etc")).toBe(false);
    expect(isIssueKey("A")).toBe(false);
    expect(isIssueKey(undefined)).toBe(false);
  });
});

describe("highestLevel", () => {
  it("returns the most severe stored level or null", () => {
    expect(highestLevel([row({ key: "a", level: "waspada" }), row({ key: "b", level: "siaga" })])).toBe("siaga");
    expect(highestLevel([row({ key: "a" })])).toBeNull();
  });
});

describe("sentimentPending", () => {
  const row = (kontraPct: number | null, level: "siaga" | null) => ({ kontraPct, level }) as IssueRow;
  it("is true only when no issue has % kontra or a level", () => {
    expect(sentimentPending([row(null, null), row(null, null)])).toBe(true);
    expect(sentimentPending([row(null, null), row(40, null)])).toBe(false);
    expect(sentimentPending([row(null, "siaga")])).toBe(false);
    expect(sentimentPending([])).toBe(false);
  });
});

describe("interim sentiment (one-shot Claude labels)", () => {
  it("flags kontra that rests on interim labels only", () => {
    expect(isInterimSentiment(row({ key: "a", kontraPct: 40, provenance: { labelled_interim: 12 } }))).toBe(true);
    expect(isInterimSentiment(row({ key: "a", kontraPct: 40, provenance: { labelled_interim: 0 } }))).toBe(false);
    expect(isInterimSentiment(row({ key: "a", kontraPct: 40, provenance: { pdf: "Daily_Brief.pdf", page: 2 } }))).toBe(false);
    expect(isInterimSentiment(row({ key: "a", kontraPct: null, provenance: { labelled_interim: 12 } }))).toBe(false);
  });

  it("is true for a section when any row is interim", () => {
    expect(sentimentInterim([row({ key: "a" }), row({ key: "b", kontraPct: 10, provenance: { labelled_interim: 3 } })])).toBe(true);
    expect(sentimentInterim([row({ key: "a" })])).toBe(false);
  });
});

describe("explainDrivers", () => {
  const base = { articles: 0, prevArticles: 0, outlets: 0, topOutlets: [], headlines: [] };

  it("returns null without any coverage", () => {
    expect(explainDrivers(base)).toBeNull();
  });

  it("states the change against the previous window and the top outlets", () => {
    const d = explainDrivers({ ...base, articles: 150, prevArticles: 100, outlets: 40, topOutlets: [{ outlet: "Kompas", articles: 12 }, { outlet: "Antara", articles: 9 }] });
    expect(d?.volume).toBe("Diberitakan 150 berita dari 40 media, naik 50% dari 100 berita di 24 jam sebelumnya.");
    expect(d?.outlets).toBe("Paling banyak dari Kompas (12), Antara (9).");
  });

  it("handles a fall, no change and an empty previous window", () => {
    expect(explainDrivers({ ...base, articles: 50, prevArticles: 100, outlets: 5 })?.volume).toContain("turun 50%");
    expect(explainDrivers({ ...base, articles: 10, prevArticles: 10, outlets: 2 })?.volume).toContain("sama dengan");
    expect(explainDrivers({ ...base, articles: 10, outlets: 2 })?.volume).toContain("belum ada berita");
    expect(explainDrivers({ ...base, articles: 10, outlets: 2 })?.outlets).toBeNull();
  });
});
