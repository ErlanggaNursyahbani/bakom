import { describe, expect, it } from "vitest";
import { ALL_LAYER, bandEdges, bandOf, geoLayers, netOf, type GeoArticle } from "./mentions";

let id = 0;
const art = (title: string, o: Partial<GeoArticle> = {}): GeoArticle => ({
  id: ++id,
  title,
  snippet: null,
  url: null,
  outlet: "Antara",
  publishedAt: new Date(`2026-10-20T0${id % 10}:00:00+07:00`),
  issueKey: null,
  sentiment: null,
  jev: false,
  ...o,
});

const ISSUES = [
  { key: "karhutla", label: "Karhutla" },
  { key: "mbg", label: "MBG" },
];

describe("netOf", () => {
  it("is % positif − % negatif of labelled, null below 10", () => {
    expect(netOf({ positif: 6, netral: 2, negatif: 2 })).toBe(40);
    expect(netOf({ positif: 5, netral: 0, negatif: 4 })).toBeNull();
  });
});

describe("geoLayers", () => {
  const articles = [
    art("Kabut asap di Pekanbaru", { issueKey: "karhutla", sentiment: "negatif", jev: true }),
    art("Karhutla Riau dan Jambi meluas", { issueKey: "karhutla", sentiment: "negatif" }),
    art("MBG di Bandung", { issueKey: "mbg", sentiment: "positif", jev: true }),
    art("Harga cabai naik"),
  ];

  it("counts each located article once per province it names, busiest first", () => {
    const [all] = geoLayers(articles, ISSUES, []);
    expect(all.key).toBe(ALL_LAYER);
    expect(all.located).toBe(3);
    expect(all.provinces.map((p) => [p.key, p.articles])).toEqual([
      ["riau", 2],
      ["jambi", 1],
      ["jawa-barat", 1],
    ]);
  });

  it("keeps sentiment counts, interim flag, issues and newest headlines per province", () => {
    const riau = geoLayers(articles, ISSUES, [])[0].provinces[0];
    expect(riau).toMatchObject({ labelled: 2, negatif: 2, positif: 0, net: null, interim: true });
    expect(riau.issues).toEqual([{ key: "karhutla", label: "Karhutla", articles: 2 }]);
    expect(riau.headlines.map((h) => h.title)).toEqual(["Karhutla Riau dan Jambi meluas", "Kabut asap di Pekanbaru"]);
    expect(typeof riau.headlines[0].publishedAt).toBe("string");
  });

  it("builds one layer per issue with only that issue's articles", () => {
    const [, mbg] = geoLayers(articles, ISSUES, [{ key: "mbg", label: "MBG" }]);
    expect(mbg).toMatchObject({ key: "mbg", label: "MBG", located: 1 });
    expect(mbg.provinces.map((p) => p.key)).toEqual(["jawa-barat"]);
  });
});

describe("bandEdges / bandOf", () => {
  it("splits at 1 and 10/25/50/75 % of the busiest province", () => {
    expect(bandEdges(168)).toEqual([1, 17, 42, 84, 126]);
    expect(bandOf(0, bandEdges(168))).toBe(0);
    expect(bandOf(17, bandEdges(168))).toBe(2);
    expect(bandOf(168, bandEdges(168))).toBe(5);
  });

  it("collapses duplicate edges on small layers and has none when empty", () => {
    expect(bandEdges(4)).toEqual([1, 2, 3]);
    expect(bandEdges(0)).toEqual([]);
  });
});
