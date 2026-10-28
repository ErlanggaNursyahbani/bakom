import { describe, expect, it } from "vitest";
import { DEFAULT_VIRAL_CALIBRATION, DEFAULT_VIRAL_CONFIG, computeVm, levelOf } from "@/lib/viral";
import { formulaText, parseVmExample, tierBands, editionSentence, escalationLevels, levelExample, sourceDoc } from "./model";

describe("Siaga rule", () => {
  it("writes the Siaga rule with the live thresholds", () => {
    const siaga = escalationLevels({ ...DEFAULT_VIRAL_CONFIG, siagaVmHigh: 80 }).find((r) => r.level === "siaga")!;
    expect(siaga.trigger).toBe("VM di atas 80 dengan kontra minimal 60%, atau VM minimal 60 dengan kontra minimal 50%");
  });

  it("matches levelOf at the written boundaries", () => {
    expect(levelOf(72.1, 60)).toBe("siaga");
    expect(levelOf(60, 50)).toBe("siaga");
    expect(levelOf(59.9, 59)).toBe("waspada");
  });
});

describe("tierBands", () => {
  it("uses the tier thresholds", () => {
    expect(tierBands(DEFAULT_VIRAL_CONFIG).map((b) => b.range)).toEqual(["0–55", "di atas 55 s.d. 72", "di atas 72"]);
  });
});

describe("formulaText", () => {
  it("prints the reference sentence, as score.py formula() does", () => {
    expect(formulaText(DEFAULT_VIRAL_CALIBRATION)).toBe(
      "Viral Meter = 60% indeks viralitas (berita 24 jam, unggahan 24 jam, interaksi video 48 jam; skala log) + " +
        "40% momentum (unggahan 6 jam terakhir vs periode sama kemarin) + 5 poin bila ada pemicu terjadwal",
    );
  });
});

describe("parseVmExample", () => {
  const provenance = {
    articles: 101,
    outlets: 40,
    posts: 3,
    video_interactions: 865567,
    video_posts: 2,
    scores: { articles: 100, posts: 60.2, video: 100 },
    board_max: { articles: 101, posts: 9, video: 865567 },
    viral_index: 86.7,
    momentum: 64.6,
    momentum_basis: "articles",
    momentum_6h: 14,
    momentum_6h_prev: 9,
    trigger_bonus: 0,
    trigger_label: null,
    calibration_version: 2,
  };

  it("reads the stored components", () => {
    const ex = parseVmExample(provenance)!;
    expect(ex.values).toEqual({ articles: 101, posts: 3, video: 865567 });
    expect(ex.scores.posts).toBe(60.2);
    expect(ex.momentumBasis).toBe("articles");
    expect(computeVm({ viralIndex: ex.viralIndex, momentum: ex.momentum, triggerBonus: ex.triggerBonus })).toBe(77.9);
  });

  it("returns null for curated provenance (PDF page) and the old fitted shape", () => {
    expect(parseVmExample({ pdf: "Daily_Brief.pdf", page: 3 })).toBeNull();
    expect(parseVmExample(null)).toBeNull();
    expect(parseVmExample({ share: 0.15, reach: 0.18, refs: {}, articles: 329, viral_index: 100, momentum: 66 })).toBeNull();
  });
});

describe("escalationLevels / levelExample", () => {
  const cfg = { tierGoldMin: 55, tierRedMin: 72, siagaVmHigh: 72, siagaKontraHigh: 60, siagaVmMid: 60, siagaKontraMid: 50 };

  it("lists L0–L4 with every column filled; only L1–L3 map to stored levels", () => {
    const levels = escalationLevels(cfg);
    expect(levels.map((l) => l.code)).toEqual(["L0", "L1", "L2", "L3", "L4"]);
    expect(levels.map((l) => l.level)).toEqual([null, "waspada", "siaga", "krisis", null]);
    for (const l of levels) {
      expect(l.definition && l.trigger && l.owner && l.rhythm).toBeTruthy();
      expect(l.actions.length).toBeGreaterThan(0);
    }
    expect(levels[2].trigger).toBe("VM di atas 72 dengan kontra minimal 60%, atau VM minimal 60 dengan kontra minimal 50%");
  });

  it("names the Siaga rule a real snapshot meets", () => {
    expect(levelExample({ name: "Demo", date: "2026-10-19", vm: 83.3, kontraPct: 76.9 }, cfg)).toEqual({ meets: true, rule: "VM di atas 72 dengan kontra minimal 60%" });
    expect(levelExample({ name: "X", date: "2026-10-23", vm: 87.9, kontraPct: 59.5 }, cfg).rule).toBe("VM minimal 60 dengan kontra minimal 50%");
    expect(levelExample({ name: "Y", date: "2026-10-23", vm: 58, kontraPct: 80 }, cfg).meets).toBe(false);
  });
});

describe("editionSentence / sourceDoc", () => {
  const base = { date: "2026-10-22", curated: false, coverSentence: null, headline: null, topName: "Karhutla", topVm: 86.1, tinggi: 5, issues: 16 };
  it("uses the curated cover sentence, else builds one from the snapshots", () => {
    expect(editionSentence({ ...base, curated: true, coverSentence: " Hari ini genap 2 tahun. " })).toBe("Hari ini genap 2 tahun.");
    expect(editionSentence(base)).toBe("Karhutla memuncaki Viral Meter (86,1); 5 dari 16 isu di tier Tinggi.");
    expect(editionSentence({ ...base, tinggi: 0 })).toBe("Karhutla memuncaki Viral Meter (86,1).");
    expect(editionSentence({ ...base, topName: null, topVm: null })).toBe("Belum ada isu terukur di edisi ini.");
  });

  it("describes known source files and falls back to the file name", () => {
    expect(sourceDoc("Peta_Pernyataan.pdf").title).toBe("Peta Pernyataan Pejabat Karhutla");
    expect(sourceDoc("lain.pdf")).toEqual({ title: "lain.pdf", description: null });
  });
});
