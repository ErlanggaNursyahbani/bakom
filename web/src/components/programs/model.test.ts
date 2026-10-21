import { describe, expect, it } from "vitest";
import {
  groupRecommendations,
  parseNewsSentiment,
  parseSubtopics,
  proKontraSplit,
  programTakeaway,
  programsTakeaway,
  rankPrograms,
  verdictSentiment,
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
      "Koperasi Desa Merah Putih dan Hilirisasi & Swasembada Energi berstatus Siaga; Koperasi Desa Merah Putih paling banyak ditolak di media sosial.",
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
