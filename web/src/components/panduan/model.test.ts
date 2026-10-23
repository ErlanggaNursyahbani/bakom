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
  it("prints the calibration in id-ID numbers", () => {
    expect(formulaText(DEFAULT_VIRAL_CALIBRATION)).toBe(
      "VM = 17,7 + 82,4 × (0,50 × indeks viral + 0,50 × momentum) / 100 + bonus pemicu",
    );
  });
});

describe("parseVmExample", () => {
  const provenance = {
    refs: { reach: [0.0354, 0.1671], share: [0.0132, 0.1115] },
    reach: 0.1828,
    share: 0.152,
    outlets: 100,
    articles: 329,
    baseline: 209.5,
    momentum: 66.2,
    viral_index: 100,
    trigger_bonus: 0,
    momentum_basis: "feeds",
    calibration_version: 1,
  };

  it("reads the stored components and rescales them", () => {
    const ex = parseVmExample(provenance)!;
    expect(ex.shareScore).toBe(100);
    expect(ex.reachScore).toBe(100);
    expect(computeVm({ viralIndex: ex.viralIndex, momentum: ex.momentum, triggerBonus: ex.triggerBonus })).toBe(86.2);
  });

  it("returns null for curated provenance (PDF page)", () => {
    expect(parseVmExample({ pdf: "Daily_Brief.pdf", page: 3 })).toBeNull();
    expect(parseVmExample(null)).toBeNull();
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
