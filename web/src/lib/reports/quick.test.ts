import { describe, expect, it } from "vitest";
import { buildFlashDraft, buildKlDraft, buildProgramDraft, isQuickId, reportLabel, type FlashData } from "./quick";

const W = { from: new Date("2026-10-18T00:00:00Z"), to: new Date("2026-10-19T00:00:00Z") };

const flash = (over: Partial<FlashData["issue"]> = {}): FlashData => ({
  date: "2026-10-19",
  asOf: new Date("2026-10-19T01:00:00Z"),
  issue: {
    key: "demo-20-oktober",
    name: "Demo 20 Oktober",
    vm: 83.3,
    vmPrev: null,
    tier: "red",
    level: "siaga",
    kontraPct: 76.9,
    proPct: null,
    trigger: "Aksi terjadwal",
    summary: null,
    analysis: [],
    dos: [],
    donts: [],
    responsibleKl: ["Polri"],
    ...over,
  },
  trend: [
    { date: "2026-10-18", vm: 48.9, level: "waspada", curated: true },
    { date: "2026-10-19", vm: 83.3, level: "siaga", curated: true },
  ],
  window: W,
  articles: { total: 0, items: [] },
  labels: { positif: 0, netral: 0, negatif: 0 },
  officials: [],
  recommendations: [],
  recommendationsDate: null,
});

describe("buildFlashDraft", () => {
  it("summarises VM, tier, level, kontra and the change from the previous edition in the trend", () => {
    const [ringkasan] = buildFlashDraft(flash());
    expect(ringkasan.body_md).toContain("Viral Meter 83,3 (Tinggi), level Siaga, kontra 76,9%, +34,4 dari edisi sebelumnya");
  });

  it("does not compare a curated VM with a pipeline VM", () => {
    const d = flash();
    const mixed = { ...d, trend: [{ ...d.trend[0], curated: false }, d.trend[1]] };
    const [ringkasan, trend] = buildFlashDraft(mixed);
    expect(ringkasan.body_md).not.toContain("dari edisi sebelumnya");
    expect(trend.body_md).toContain("metode berbeda");
  });

  it("writes Belum ada data instead of inventing what is missing", () => {
    const s = Object.fromEntries(buildFlashDraft(flash({ trigger: null })).map((x) => [x.key, x.body_md]));
    expect(s.pemicu).toContain("Belum ada data");
    expect(s.berita).toBe("Belum ada data");
    expect(s.rekomendasi).toBe("Belum ada data");
  });

  it("puts the section the request asks about right after the summary", () => {
    expect(buildFlashDraft(flash(), "aktor").map((s) => s.key).slice(0, 2)).toEqual(["ringkasan", "aktor"]);
    expect(buildFlashDraft(flash(), "flash").at(-1)?.key).toBe("sumber");
  });
});

describe("buildProgramDraft / buildKlDraft", () => {
  it("ranks programs by VM and names the ones at Siaga", () => {
    const [ringkasan] = buildProgramDraft({
      editionDate: "2026-10-20",
      date: "2026-10-19",
      programs: [
        { name: "Kopdes", vm: 66.3, level: "siaga", socialPro: 10, socialKontra: 50, newsVerdict: null },
        { name: "MBG", vm: 71.7, level: "waspada", socialPro: 24, socialKontra: 76, newsVerdict: "Netral" },
      ],
    });
    expect(ringkasan.body_md).toContain("**MBG** (71,7, Waspada)");
    expect(ringkasan.body_md).toContain("Siaga atau lebih: Kopdes.");
  });

  it("lists misaligned statements with their action", () => {
    const sections = buildKlDraft({
      date: "2026-10-20",
      registerDate: "2026-10-20",
      counts: { sejalan: 1, perlu_diselaraskan: 1, menekan: 0, netral: 0, total: 2 },
      misaligned: [{ speaker: "Menkes", institution: "Kemenkes", date: "2026-10-18", summary: "Tetap di rumah", alignment: "Perlu diselaraskan", action: "Samakan data." }],
      vm: [],
      sentiment: [],
    });
    expect(sections[0].body_md).toContain("1 belum sejalan");
    expect(sections[1].body_md).toContain("_Aksi: Samakan data._");
  });
});

describe("reportLabel / isQuickId", () => {
  it("names generated reports, else the brief kind", () => {
    expect(reportLabel("topic", { report: "presiden" })).toBe("President & VP Watch");
    expect(reportLabel("statement_map", { report: "kl" })).toBe("K/L Watch");
    expect(reportLabel("topic", { report: "toString" })).toBe("Ringkasan Topik");
    expect(reportLabel("daily", null)).toBe("Daily Brief");
    expect(isQuickId("flash")).toBe(true);
    expect(isQuickId("x")).toBe(false);
  });
});
