import { describe, expect, it } from "vitest";
import {
  fillDays,
  groupRecommendations,
  parseNewsSentiment,
  parseSubtopics,
  proKontraSplit,
  programTakeaway,
  programsBody,
  programsRangeTakeaway,
  programsTakeaway,
  rankProgramVm,
  rankPrograms,
  netTone,
  portfolioRisk,
  portfolioRows,
  readSplit,
  socialNet,
  verdictSentiment,
  type ProgramIssue,
  type ProgramRow,
  type RecommendationRow,
} from "./model";

function prog(over: Partial<ProgramRow>): ProgramRow {
  return {
    key: "p",
    name: "Program",
    issueKey: null,
    socialPro: null,
    socialKontra: null,
    socialNote: null,
    newsVerdict: null,
    newsSentiment: null,
    subtopics: [],
    topCommentParaphrase: null,
    vm: null,
    level: null,
    provenance: null,
    ...over,
  };
}

function rec(over: Partial<RecommendationRow>): RecommendationRow {
  return {
    id: 1,
    product: "daily",
    kind: null,
    priority: "P2",
    priorityLabel: null,
    timing: null,
    action: "a",
    actors: [],
    kpi: null,
    goal: null,
    channel: null,
    risk: null,
    sortOrder: 1,
    ...over,
  };
}

describe("pro/kontra split", () => {
  it("normalises to 100 and rejects missing sides", () => {
    expect(proKontraSplit(76, 24)).toEqual({ pro: 76, kontra: 24 });
    expect(proKontraSplit(30, 69)).toEqual({ pro: 30.3, kontra: 69.7 });
    expect(proKontraSplit(null, 24)).toBeNull();
    expect(proKontraSplit(0, 0)).toBeNull();
  });
});

describe("jsonb parsing", () => {
  it("parses news sentiment and refuses incomplete objects", () => {
    expect(
      parseNewsSentiment({
        score: 36,
        window: "13–20 Okt",
        neutral_pct: 22.5,
        negative_pct: 20.6,
        positive_pct: 56.9,
      }),
    ).toEqual({
      positivePct: 56.9,
      neutralPct: 22.5,
      negativePct: 20.6,
      score: 36,
      window: "13–20 Okt",
    });
    expect(parseNewsSentiment({ positive_pct: "56" })).toBeNull();
    expect(parseNewsSentiment(null)).toBeNull();
  });

  it("parses subtopics, dropping malformed entries and unknown sentiments", () => {
    expect(parseSubtopics([{ label: "Menu", sentiment: "positif" }, { label: "" }, "x", { label: "Harga", sentiment: "??" }])).toEqual([
      { label: "Menu", sentiment: "positif" },
      { label: "Harga", sentiment: null },
    ]);
    expect(parseSubtopics({})).toEqual([]);
  });

  it("reads the verdict wording", () => {
    expect(verdictSentiment("cenderung positif")).toBe("positif");
    expect(verdictSentiment("cenderung berimbang")).toBe("netral");
    expect(verdictSentiment("cenderung negatif")).toBe("negatif");
    expect(verdictSentiment(null)).toBeNull();
  });
});

describe("ranking and takeaways", () => {
  const rows = [
    prog({
      key: "mbg",
      name: "MBG (Makan Bergizi Gratis)",
      vm: 71.7,
      level: "waspada",
      socialPro: 76,
      socialKontra: 24,
    }),
    prog({
      key: "kopdes",
      name: "Koperasi Desa Merah Putih",
      vm: 66.3,
      level: "siaga",
      socialPro: 29,
      socialKontra: 71,
    }),
    prog({
      key: "energi",
      name: "Hilirisasi & Swasembada Energi",
      vm: 65.3,
      level: "siaga",
    }),
    prog({ key: "rumah", name: "3 Juta Rumah", vm: 46.6 }),
    prog({ key: "danantara", name: "Danantara" }),
  ];

  it("ranks by level, then VM, unknowns last", () => {
    expect(rankPrograms(rows).map((r) => r.key)).toEqual(["kopdes", "energi", "mbg", "rumah", "danantara"]);
  });

  it("summarises the page without raw numbers", () => {
    expect(programsTakeaway(rows)).toBe(
      "2 program berstatus Siaga; Koperasi Desa Merah Putih paling banyak ditolak di media sosial.",
    );
    expect(programsTakeaway([])).toMatch(/Belum ada data/);
  });

  it("describes one program", () => {
    expect(programTakeaway({ ...rows[0], newsVerdict: "cenderung berimbang" })).toBe(
      "Media sosial mayoritas mendukung MBG; berita berimbang.",
    );
    expect(programTakeaway(rows[4])).toBe("Percakapan media sosial soal Danantara belum cukup untuk diukur; nada berita belum ada data.");
  });
});

describe("recommendations", () => {
  it("groups by product in a fixed order and sorts by priority then printed order", () => {
    const g = groupRecommendations([
      rec({ id: 1, product: "media_summary", priority: "P1" }),
      rec({ id: 2, product: "daily", priority: "P2", sortOrder: 1 }),
      rec({ id: 3, product: "daily", priority: "P1", sortOrder: 5 }),
      rec({ id: 4, product: null }),
    ]);
    expect(g.map((x) => x.label)).toEqual(["Daily Brief", "Media Summary", "Lainnya"]);
    expect(g[0].items.map((r) => r.id)).toEqual([3, 2]);
  });
});

describe("date range", () => {
  const vm = (name: string, avgVm: number | null, daysTinggi = 0) => ({
    key: name.toLowerCase(),
    name,
    series: avgVm === null ? null : { avgVm, daysTinggi },
  });

  it("ranks by average VM, programs without one last", () => {
    expect(rankProgramVm([vm("B", null), vm("A", 60), vm("C", 70)]).map((r) => r.name)).toEqual(["C", "A", "B"]);
  });

  it("fills the range's days, leaving missing snapshots as gaps", () => {
    expect(fillDays(["2026-10-15", "2026-10-16"], [{ date: "2026-10-16", vm: 70, tier: "gold" }])).toEqual([
      { date: "2026-10-15", vm: null, tier: null },
      { date: "2026-10-16", vm: 70, tier: "gold" },
    ]);
  });

  it("states the most viral program and how many touched Tinggi", () => {
    expect(programsRangeTakeaway([vm("MBG (Makan Bergizi Gratis)", 75, 2), vm("CKG", 70, 1), vm("Rumah", 50)])).toBe(
      "MBG paling viral sepanjang rentang; 2 program sempat masuk zona Tinggi.",
    );
    expect(programsRangeTakeaway([vm("MBG", 75, 2), vm("CKG", 70, 1)])).toBe("MBG paling viral sepanjang rentang; semua program sempat masuk zona Tinggi.");
    expect(programsRangeTakeaway([vm("MBG", 75, 2), vm("CKG", 70)])).toBe(
      "MBG paling viral sepanjang rentang dan satu-satunya yang masuk zona Tinggi.",
    );
    expect(programsRangeTakeaway([vm("CKG", 50)])).toBe("CKG paling viral sepanjang rentang; tidak ada program yang masuk zona Tinggi.");
    expect(programsRangeTakeaway([vm("CKG", null)])).toBe("Belum ada Viral Meter program prioritas dalam rentang ini.");
  });
});

describe("socialNet", () => {
  it("is pro minus kontra on the normalised split", () => {
    expect(socialNet({ socialPro: 76, socialKontra: 24 })).toBe(52);
    expect(socialNet({ socialPro: 29, socialKontra: 71 })).toBe(-42);
  });
  it("is null when a side is missing", () => {
    expect(socialNet({ socialPro: 40, socialKontra: null })).toBeNull();
  });
});

describe("programsBody", () => {
  it("names the most viral program and the measured share", () => {
    const rows = [
      prog({ name: "MBG (Makan Bergizi Gratis)", vm: 71.7, socialPro: 76, socialKontra: 24 }),
      prog({ name: "3 Juta Rumah", vm: 46.6 }),
      prog({ name: "Danantara", vm: null }),
    ];
    expect(programsBody(rows)).toBe("VM tertinggi: MBG (71,7). Ukuran pro/kontra media sosial baru ada untuk 1 dari 3 program.");
  });
});

describe("readSplit (sampel <10, tidak disimpulkan)", () => {
  it("does not conclude below 10 labelled items, even with percentages", () => {
    expect(readSplit(60, 40, 7)).toEqual({ kind: "small", n: 7 });
  });

  it("reads the split from 10 items, or when n is unknown", () => {
    expect(readSplit(60, 40, 10)).toEqual({ kind: "ok", split: { pro: 60, kontra: 40 }, n: 10 });
    expect(readSplit(29, 71, null).kind).toBe("ok");
  });

  it("treats the brief's 'percakapan sangat sedikit' as a small sample, other gaps as not measured", () => {
    expect(readSplit(null, null, null, "percakapan sangat sedikit")).toEqual({ kind: "small", n: null });
    expect(readSplit(null, null, null, null)).toEqual({ kind: "none" });
  });
});

function issue(over: Partial<ProgramIssue>): ProgramIssue {
  return { key: "p", name: "Program", issueKey: "i", issueName: "Isu", vm: null, proPct: null, kontraPct: null, level: null, labelled: null, ...over };
}

describe("portfolioRows", () => {
  const all = [
    issue({ key: "a", name: "Alpha", vm: 40, proPct: 50, kontraPct: 10, labelled: 20, level: "waspada" }),
    issue({ key: "b", name: "Beta", vm: 80, proPct: 20, kontraPct: 60, labelled: 7 }),
    issue({ key: "c", name: "Gamma (GM)", vm: null }),
  ];

  it("pipeline: linked-issue VM and net = pro − kontra, numbered by VM, small samples not concluded", () => {
    const rows = portfolioRows("pipeline", all);
    expect(rows.map((r) => [r.key, r.no, r.vm, r.net, r.netGap])).toEqual([
      ["b", 1, 80, null, "small"],
      ["a", 2, 40, 40, null],
      ["c", 3, null, null, "none"],
    ]);
    expect(rows[1].level).toBe("waspada");
  });

  it("kurasi: VM, level and social net from the edition's cards, ignoring the issue snapshot", () => {
    const cards = [
      prog({ key: "a", name: "Alpha", vm: 66.3, level: "siaga", socialPro: 29, socialKontra: 71 }),
      prog({ key: "b", name: "Beta", vm: 50, socialNote: "percakapan sangat sedikit" }),
    ];
    const rows = portfolioRows("kurasi", all, cards);
    expect(rows.map((r) => [r.key, r.no, r.vm, r.net, r.netGap, r.level])).toEqual([
      ["a", 1, 66.3, -42, null, "siaga"],
      ["b", 2, 50, null, "small", null],
      ["c", 3, null, null, "none", null],
    ]);
  });
});

describe("portfolioRisk", () => {
  it("reads risk off the map quadrant", () => {
    expect(portfolioRisk(70, -20, 55)).toBe("tinggi");
    expect(portfolioRisk(40, -20, 55)).toBe("sedang");
    expect(portfolioRisk(55, -20, 55)).toBe("sedang");
    expect(portfolioRisk(90, 0, 55)).toBe("rendah");
    expect(portfolioRisk(null, -20, 55)).toBeNull();
    expect(portfolioRisk(70, null, 55)).toBeNull();
  });
});

describe("netTone", () => {
  it("bands at ±10", () => {
    expect([netTone(10), netTone(9), netTone(-9), netTone(-10)]).toEqual(["positive", "neutral", "neutral", "negative"]);
  });
});
