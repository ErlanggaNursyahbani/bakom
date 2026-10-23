import { describe, expect, it } from "vitest";
import { fmtWindow, liveWindow, mentionMatcher, mentionSentiment, nameVariants, rankMentions } from "./live";

describe("liveWindow", () => {
  const now = new Date("2026-10-22T07:00:00Z"); // 14.00 WIB

  it("is the last 24 h for the latest edition", () => {
    const w = liveWindow("2026-10-22", "2026-10-22", now);
    expect(w.to).toEqual(now);
    expect(w.from).toEqual(new Date("2026-10-21T07:00:00Z"));
  });

  it("is the WIB news day 07.00 → 07.00 for an older edition", () => {
    const w = liveWindow("2026-10-21", "2026-10-22", now);
    expect(w.from).toEqual(new Date("2026-10-20T07:00:00+07:00"));
    expect(w.to).toEqual(new Date("2026-10-21T07:00:00+07:00"));
    expect(fmtWindow(w)).toBe("20 Okt 07.00 – 21 Okt 07.00 WIB");
  });
});

describe("mention matching", () => {
  it("adds the name without its rank prefix as an alias", () => {
    expect(nameVariants("Kombes Pol Pipit Subiyanto")).toEqual(["Kombes Pol Pipit Subiyanto", "Pipit Subiyanto"]);
    expect(nameVariants("Irjen Pol. Johnny Eddizon Isir")).toEqual(["Irjen Pol. Johnny Eddizon Isir", "Johnny Eddizon Isir"]);
    expect(nameVariants("Prabowo Subianto")).toEqual(["Prabowo Subianto"]);
  });

  it("matches whole words, case-insensitively, across spacing and apostrophe variants", () => {
    expect(mentionMatcher("Sugiono").test("Menlu SUGIONO bertemu mitra")).toBe(true);
    expect(mentionMatcher("Sugiono").test("Pak Sugionoto hadir")).toBe(false);
    expect(mentionMatcher("Bahlil Lahadalia").test("kata Bahlil  Lahadalia.")).toBe(true);
    expect(mentionMatcher("Abdul Mu'ti").test("Mendikdasmen Abdul Mu'ti")).toBe(true);
    expect(mentionMatcher("Kombes Pol Pipit Subiyanto").test("Pipit Subiyanto menyebut")).toBe(true);
    expect(mentionMatcher("A.B (x)").test("A.B (x) hadir")).toBe(true); // regex characters are escaped
  });
});

describe("rankMentions", () => {
  const officials = [
    { slug: "a", name: "Prabowo Subianto" },
    { slug: "b", name: "Bahlil Lahadalia" },
    { slug: "c", name: "Rudy Mas’ud" },
    { slug: "d", name: "Erick Thohir" },
  ];

  it("counts articles (not occurrences), drops unmentioned officials, ties alphabetical", () => {
    const texts = [
      "Prabowo Subianto lantik menteri; Prabowo Subianto pidato",
      "Bahlil Lahadalia soal BBM",
      "prabowo subianto dan Bahlil Lahadalia rapat",
      "Gubernur Rudy Mas'ud tinjau karhutla",
    ];
    expect(rankMentions(officials, texts).map((o) => [o.slug, o.mentions])).toEqual([
      ["b", 2], // Bahlil before Prabowo on a tie
      ["a", 2],
      ["c", 1],
    ]);
  });

  it("returns nothing for no texts", () => {
    expect(rankMentions(officials, [])).toEqual([]);
  });
});

describe("mentionSentiment", () => {
  it("nets positif − negatif over the labelled texts that name the official, in %", () => {
    const rows = [
      { text: "Nusron Wahid dipanggil KPK", sentiment: "negatif" },
      { text: "Menteri Nusron Wahid resmikan sertifikat", sentiment: "positif" },
      { text: "Nusron  Wahid hadiri sidang kabinet", sentiment: "netral" },
      { text: "Nusron Wahid lagi", sentiment: "negatif" },
      { text: "Grace Fu soal kabut asap", sentiment: "negatif" },
    ];
    expect(mentionSentiment("Nusron Wahid", rows)).toEqual({ net: -25, n: 4, interim: true });
    expect(mentionSentiment("Raja Juli Antoni", rows)).toBeNull();
  });
});
