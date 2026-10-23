import { describe, expect, it } from "vitest";
import {
  chronoWindow,
  direction,
  evidenceFilter,
  isOfficialPortal,
  netOf,
  parseTopic,
  pickKeywords,
  topicRisk,
  wordStartPattern,
} from "./topic";

describe("chronoWindow", () => {
  it("accepts the five window chips and falls back to 7", () => {
    expect(chronoWindow("3")).toBe(3);
    expect(chronoWindow("10")).toBe(10);
    expect(chronoWindow(undefined)).toBe(7);
    expect(chronoWindow("4")).toBe(7);
    expect(chronoWindow("abc")).toBe(7);
  });
});

describe("direction", () => {
  it("compares the newest day with the day before, ±15 %", () => {
    expect(direction([10, 10, 12], false)).toBe("naik");
    expect(direction([10, 10, 8], false)).toBe("turun");
    expect(direction([10, 10, 11], false)).toBe("stabil");
    expect(direction([0, 0, 0], false)).toBe("stabil");
    expect(direction([0, 0, 3], false)).toBe("naik");
  });
  it("skips a running last day", () => {
    expect(direction([10, 20, 2], true)).toBe("naik");
  });
  it("gives null on a gap or a single day", () => {
    expect(direction([null, 5], false)).toBeNull();
    expect(direction([5], false)).toBeNull();
    expect(direction([5, 5, 1], true)).toBe("stabil");
  });
});

describe("pickKeywords", () => {
  it("skips phrases that share a word with one already picked", () => {
    const rows = [
      { phrase: "prabowo gibran", articles: 700 },
      { phrase: "sekolah rakyat", articles: 500 },
      { phrase: "ijazah gibran", articles: 300 },
      { phrase: "kabut asap", articles: 160 },
      { phrase: "asap karhutla", articles: 150 },
    ];
    expect(pickKeywords(rows, 8)).toEqual(["prabowo gibran", "sekolah rakyat", "kabut asap"]);
    expect(pickKeywords(rows, 2)).toEqual(["prabowo gibran", "sekolah rakyat"]);
  });
});

describe("parseTopic", () => {
  it("is null without the param and rejects short or long input", () => {
    expect(parseTopic(undefined)).toBeNull();
    expect(parseTopic(" a ")).toMatchObject({ ok: false });
    expect(parseTopic("x".repeat(81))).toMatchObject({ ok: false });
  });
  it("splits into unique words of 3+ letters, or keeps a short query whole", () => {
    expect(parseTopic("  Kabut   asap di Riau ")).toEqual({ ok: true, q: "Kabut asap di Riau", terms: ["kabut", "asap", "riau"] });
    expect(parseTopic("AI")).toEqual({ ok: true, q: "AI", terms: ["ai"] });
  });
});

describe("wordStartPattern", () => {
  it("anchors at a word start and escapes regex characters", () => {
    expect(wordStartPattern("asap")).toBe("\\masap");
    expect(wordStartPattern("c++")).toBe("\\mc\\+\\+");
  });
});

describe("topicRisk", () => {
  it("is Tinggi on net ≤ −50 with enough labels, or when the main issue is above the red VM threshold", () => {
    expect(topicRisk(-60, 12, null)).toBe("tinggi");
    expect(topicRisk(10, 12, 80)).toBe("tinggi");
  });
  it("is Sedang on a net of −10 or below, Rendah otherwise (±10 is balanced)", () => {
    expect(topicRisk(-10, 12, 60)).toBe("sedang");
    expect(topicRisk(-5, 12, 60)).toBe("rendah");
    expect(topicRisk(5, 12, 60)).toBe("rendah");
  });
  it("ignores a net from fewer than 10 labelled articles", () => {
    expect(topicRisk(-90, 4, null)).toBeNull();
    expect(topicRisk(-90, 4, 40)).toBe("rendah");
  });
  it("uses the configured threshold", () => {
    expect(topicRisk(null, 0, 70, { tierGoldMin: 50, tierRedMin: 65 })).toBe("tinggi");
  });
});

describe("netOf", () => {
  it("is (pos − neg) / labelled in whole percent", () => {
    expect(netOf(3, 1, 8)).toBe(25);
    expect(netOf(0, 0, 0)).toBeNull();
  });
});

describe("isOfficialPortal", () => {
  it("matches ministries, regional governments, agencies and go.id hosts", () => {
    for (const o of ["Kementerian Kehutanan", "pemerintah Kabupaten Aceh Barat Daya", "InfoPublik", "Presiden RI", "TNI AU", "Media Hub | POLRI", "www.kpk.go.id", "Website Resmi Polri"])
      expect(isOfficialPortal(o), o).toBe(true);
  });
  it("leaves news outlets alone", () => {
    for (const o of ["Kompas.com", "Suara Pemerintah", "detikcom", "ANTARA", "Tempo"]) expect(isOfficialPortal(o), o).toBe(false);
    expect(isOfficialPortal(null)).toBe(false);
  });
});

describe("evidenceFilter", () => {
  it("accepts the five chips and falls back to semua", () => {
    expect(evidenceFilter("portal")).toBe("portal");
    expect(evidenceFilter("x")).toBe("semua");
    expect(evidenceFilter(undefined)).toBe("semua");
  });
});
