import { describe, expect, it } from "vitest";
import { NO_DATA } from "@/lib/format";
import { inlineText, parseMarkdown } from "./markdown";
import { buildPeriodDraft, periodTitle, readPeriod, type PeriodDraftData } from "./period";

const full: PeriodDraftData = {
  period: { from: "2026-10-16", to: "2026-10-22", preset: "7d" },
  editions: [
    { date: "2026-10-16", kind: "pipeline" },
    { date: "2026-10-19", kind: "pipeline" },
    { date: "2026-10-20", kind: "curated" },
    { date: "2026-10-21", kind: "pipeline" },
    { date: "2026-10-22", kind: "pipeline" },
  ],
  window: { from: new Date("2026-10-15T00:00:00Z"), to: new Date("2026-10-22T07:05:00Z") },
  issueDays: ["2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"],
  issues: [
    {
      label: "MBG",
      points: [
        { date: "2026-10-16", vm: 60 },
        { date: "2026-10-20", vm: 80 },
        { date: "2026-10-22", vm: 74.5 },
      ],
      avgVm: 71.5,
      peak: { vm: 80, date: "2026-10-20" },
      daysTinggi: 2,
      delta: 14.5,
    },
    { label: "IHSG | MSCI", points: [{ date: "2026-10-22", vm: 50 }], avgVm: 50, peak: { vm: 50, date: "2026-10-22" }, daysTinggi: 0, delta: null },
    { label: "Karhutla", points: [{ date: "2026-10-16", vm: 58 }, { date: "2026-10-22", vm: 40 }], avgVm: 49, peak: { vm: 58, date: "2026-10-16" }, daysTinggi: 0, delta: -18 },
  ],
  articles: {
    total: 1234,
    tagged: 980,
    outlets: [
      { outlet: "Kompas", articles: 300 },
      { outlet: "Detik", articles: 200 },
    ],
    perDay: [
      { date: "2026-10-20", articles: 700 },
      { date: "2026-10-21", articles: 534 },
    ],
    issues: [{ label: "MBG", total: 400 }],
  },
  mentions: { scanned: 1234, officials: [{ name: "Prabowo Subianto", position: "Presiden", mentions: 120 }] },
  statements: [
    { alignment: "sejalan", editionDate: "2026-10-20" },
    { alignment: "menekan", editionDate: "2026-10-20" },
    { alignment: "menekan", editionDate: "2026-10-20" },
  ],
  statementsThrough: "2026-10-20",
  arahan: { editionDate: "2026-10-20", items: [{ timing: "Pagi", action: "Rilis *data* MBG.", actors: ["BGN"], provenance: { pdf: "Daily_Brief.pdf", page: 2 } }] },
};

const byKey = (d: PeriodDraftData) => Object.fromEntries(buildPeriodDraft(d).map((s) => [s.key, s.body_md]));

const empty: PeriodDraftData = {
  ...full,
  editions: [{ date: "2026-10-22", kind: "pipeline" }],
  issueDays: [],
  issues: [],
  articles: { total: 0, tagged: 0, outlets: [], perDay: [], issues: [] },
  mentions: { scanned: 0, officials: [] },
  statements: [],
  statementsThrough: null,
  arahan: null,
};

describe("buildPeriodDraft", () => {
  it("builds the eight period sections in order", () => {
    expect(buildPeriodDraft(full).map((s) => s.key)).toEqual([
      "ringkasan-periode",
      "isu-teratas",
      "isu-naik",
      "media-volume",
      "tokoh",
      "pernyataan",
      "arahan",
      "cakupan",
    ]);
  });

  it("states coverage from the editions, not the calendar", () => {
    const s = byKey(full);
    expect(s["ringkasan-periode"]).toContain("16–22 Okt 2026 (7 hari) · data tersedia 5 dari 7 hari");
    expect(s.cakupan).toContain("data tersedia 5 dari 7 hari (1 kurasi dari PDF klien, 4 pipeline");
    expect(s.cakupan).toContain("Hari tanpa edisi: 17 Okt, 18 Okt.");
    expect(s["media-volume"]).toContain("Data tersedia 2 dari 7 hari");
  });

  it("ranks issues by average VM with peak, Tinggi days and days with data", () => {
    const [table] = parseMarkdown(byKey(full)["isu-teratas"]);
    expect(table.type).toBe("table");
    if (table.type !== "table") return;
    expect(table.rows[0].map(inlineText)).toEqual(["1", "MBG", "71,5", "80,0 (20 Okt)", "2", "3 dari 7"]);
    expect(table.rows[1].map(inlineText)[1]).toBe("IHSG | MSCI");
  });

  it("lists only issues that rose, with first and last VM", () => {
    const s = byKey(full)["isu-naik"];
    expect(s).toBe("1. **MBG:** 60,0 (16 Okt) → 74,5 (22 Okt), +14,5");
    expect(byKey({ ...full, issues: [full.issues[2]] })["isu-naik"]).toBe("Tidak ada isu yang Viral Meter-nya naik dalam periode ini.");
  });

  it("counts statements by alignment and says where the curated register stops", () => {
    const s = byKey(full).pernyataan;
    expect(s).toContain("| Menekan | 2 |");
    expect(s).toContain("| Sejalan | 1 |");
    expect(s).toContain("| **Total** | **3** |");
    expect(s).toContain("Data kurasi s.d. Selasa, 20 Oktober 2026");
  });

  it("gives Arahan with its source edition and escapes database text", () => {
    const s = byKey(full).arahan;
    expect(s).toContain("Rilis \\*data\\* MBG.");
    expect(s).toContain("Sumber: Arahan P1 edisi Selasa, 20 Oktober 2026, Daily\\_Brief.pdf hal. 2._");
    const before = byKey({ ...full, arahan: { ...full.arahan!, editionDate: "2026-10-10" } }).arahan;
    expect(before).toContain("(sebelum periode ini)");
  });

  it("writes 'Belum ada data' instead of numbers when a dataset is empty", () => {
    const s = byKey(empty);
    for (const k of ["isu-teratas", "media-volume", "tokoh", "pernyataan", "arahan"]) expect(s[k]).toBe(NO_DATA);
    expect(s["isu-naik"]).toContain(NO_DATA);
    expect(s["ringkasan-periode"]).toContain(`Viral Meter: ${NO_DATA}.`);
    expect(s["ringkasan-periode"]).not.toMatch(/artikel|Pernyataan/);
    expect(s.cakupan).toContain("Hari tanpa edisi: 16 Okt, 17 Okt, 18 Okt, 19 Okt, 20 Okt, 21 Okt.");
  });

  it("never mentions article sentiment values", () => {
    expect(byKey(full).cakupan).toContain("tidak memuat sentimen artikel");
    expect(buildPeriodDraft(full).map((s) => s.body_md).join("\n")).not.toMatch(/positif|negatif/i);
  });
});

describe("period title and provenance", () => {
  it("titles the report by length and span", () => {
    expect(periodTitle(full.period)).toBe("Laporan 7 hari · 16–22 Okt 2026");
    expect(periodTitle({ from: "2026-09-28", to: "2026-10-04" })).toBe("Laporan 7 hari · 28 Sep – 4 Okt 2026");
  });

  it("reads the stored period back and rejects malformed provenance", () => {
    const stored = { generator: "template", period: { from: "2026-10-16", to: "2026-10-22", preset: "7d" }, coverage: { available: 5, total: 7 } };
    const r = readPeriod(stored);
    expect(r).toEqual({ period: { from: "2026-10-16", to: "2026-10-22", preset: "7d" }, coverage: { available: 5, total: 7 } });
    expect(readPeriod({ generator: "template", edition: "2026-10-20" })).toBeNull();
    expect(readPeriod({ period: { from: "x", to: "2026-10-22" }, coverage: { available: 1, total: 1 } })).toBeNull();
    expect(readPeriod(null)).toBeNull();
  });
});
