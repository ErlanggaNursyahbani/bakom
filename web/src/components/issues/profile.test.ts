import { describe, expect, it } from "vitest";
import type { ActorEntry } from "./actorDb";
import { buildProfile, mentionsPerDay, newsSentiment, safeUrl, topOutlets, type ProfileInput } from "./profile";

const actor: ActorEntry = {
  key: "o:raja-juli-antoni",
  name: "Raja Juli Antoni",
  kind: "pejabat",
  role: "Menteri Kehutanan · Kemenhut",
  slug: "raja-juli-antoni",
  institution: "Kemenhut",
  stance: "kontra",
  counts: { kontra: 2, netral: 0, pro: 1 },
  statements: 3,
  mentions: 2,
  issues: [{ key: "karhutla", label: "Karhutla", statements: 3, articles: 2 }],
  risk: { score: 67, band: "tinggi", kontraShare: 2 / 3, volume: 1 },
};

const base: ProfileInput = {
  actor,
  institution: { abbr: "Kemenhut", name: "Kementerian Kehutanan", type: "Kementerian" },
  colleagues: [],
  position: "Menteri Kehutanan",
  group: null,
  statements: [
    { date: "2026-10-18", cluster: "status-karhutla", subtopic: "Titik panas", summary: "Titik panas turun.", alignment: "menekan", isTrigger: true, outlets: ["Kompas"], url: "javascript:alert(1)" },
    { date: "2026-10-17", cluster: "status-karhutla", subtopic: "Titik panas", summary: "Operasi diperluas.", alignment: "menekan", isTrigger: false, outlets: [], url: null },
    { date: null, cluster: "penegakan-hukum", subtopic: null, summary: "Izin dicabut.", alignment: "sejalan", isTrigger: false, outlets: [], url: null },
  ],
  registerDate: "2026-10-20",
  articles: [
    { title: "Menhut tinjau Riau", url: "https://example.org/a", outlet: "Kompas", publishedAt: new Date("2026-10-19T03:00:00Z"), sentiment: "negatif", jev: true },
    { title: "Menhut di DPR", url: null, outlet: "Tempo", publishedAt: new Date("2026-10-19T20:00:00Z"), sentiment: "positif", jev: false },
  ],
  window: { from: new Date("2026-10-16T00:00:00Z"), to: new Date("2026-10-20T00:00:00Z") },
  coActors: [{ name: "Suharyanto", stance: "pro", count: 1 }],
  curatedSentiment: [],
  sentimentDate: null,
  watch: [{ key: "karhutla", label: "Karhutla", vm: 74.2, tier: "red", level: "siaga" }],
  snapshotDate: "2026-10-20",
  arahan: [],
  arahanDate: null,
  kl: null,
  generatedAt: new Date("2026-10-20T01:00:00Z"),
};

describe("buildProfile", () => {
  const r = buildProfile(base);

  it("has the 19 numbered sections in order, plus Tingkat risiko after 10 and Arahan terkait after 16", () => {
    expect(r.sections.filter((s) => s.no !== null).map((s) => s.no)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    const ids = r.sections.map((s) => s.id);
    expect(ids.indexOf("risiko")).toBe(ids.indexOf("media") + 1);
    expect(ids.indexOf("arahan")).toBe(ids.indexOf("watchlist") + 1);
    expect(r.title).toBe("Profiling Report: Raja Juli Antoni");
  });

  it("lists every gap in section 12 and never invents political affiliation or social accounts", () => {
    const celah = r.sections.find((s) => s.id === "celah")!;
    const items = celah.blocks[0].t === "list" ? celah.blocks[0].items : [];
    expect(items).toEqual(r.gaps);
    expect(items.some((g) => g.startsWith("Afiliasi partai"))).toBe(true);
    expect(items.some((g) => g.startsWith("Akun media sosial"))).toBe(true);
    expect(items.some((g) => g.startsWith("Tidak ada sentimen kurasi"))).toBe(true);
  });

  it("only links http(s) URLs", () => {
    const episode = r.sections.find((s) => s.id === "episode")!;
    const table = episode.blocks[0];
    expect(table.t === "table" && table.rows[0][1]).toBe("Titik panas turun."); // javascript: link dropped
    const media = r.sections.find((s) => s.id === "media")!;
    const headlines = media.blocks.find((b) => b.t === "table");
    expect(headlines?.t === "table" && headlines.rows.flat().some((c) => typeof c === "object" && c.href === "https://example.org/a")).toBe(true);
  });

  it("derives readouts from the risk band and Siaga issues only", () => {
    const imp = r.sections.find((s) => s.id === "implikasi")!;
    expect(imp.blocks[0].t === "list" && imp.blocks[0].items).toEqual([
      "Pernyataan menekan dengan sorotan berita tinggi pada isu Karhutla: kandidat pemantauan harian.",
      "Terkait isu berstatus Karhutla (Siaga).",
    ]);
  });

  it("builds the ego network from issues and co-mentioned actors", () => {
    expect(r.ego.neighbours.map((n) => n.id)).toEqual(["issue:karhutla", "co:Suharyanto"]);
  });

  it("says risk is not assessed without statements", () => {
    const none = buildProfile({ ...base, actor: { ...actor, statements: 0, counts: { kontra: 0, netral: 0, pro: 0 }, stance: "netral", risk: null }, statements: [] });
    expect(none.gaps.some((g) => g.startsWith("Risiko belum dinilai"))).toBe(true);
    expect(none.sections.find((s) => s.id === "kesimpulan")?.blocks[0]).toMatchObject({ text: expect.stringContaining("NETRAL (belum ada pernyataan di register)") });
  });
});

describe("helpers", () => {
  it("nets sentiment over labelled articles and flags interim labels", () => {
    expect(newsSentiment([{ sentiment: null, jev: true }])).toBeNull();
    expect(newsSentiment(base.articles)).toEqual({ positif: 1, netral: 0, negatif: 1, labelled: 2, net: 0, interim: true });
  });
  it("counts mentions per WIB day and top outlets", () => {
    // 19 Okt 03.00 UTC = 19 Okt WIB; 19 Okt 20.00 UTC = 20 Okt 03.00 WIB
    expect(mentionsPerDay(base.articles)).toEqual([
      { label: "19 Okt", value: 1 },
      { label: "20 Okt", value: 1 },
    ]);
    expect(topOutlets([{ outlet: "B" }, { outlet: "A" }, { outlet: "B" }, { outlet: null }], 5)).toEqual([
      { label: "B", value: 2 },
      { label: "A", value: 1 },
    ]);
  });
  it("accepts only http(s) URLs", () => {
    expect(safeUrl("https://a.id/x")).toBe("https://a.id/x");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});
