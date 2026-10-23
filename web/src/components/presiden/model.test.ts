import { describe, expect, it } from "vitest";
import {
  compareHeadline,
  latestArticles,
  netOf,
  newsDay,
  parseView,
  perDay,
  personHeadline,
  personMatcher,
  topIssues,
  cellText,
  compareRows,
  type ComparePerson,
  type WatchArticle,
} from "./model";

const art = (id: number, iso: string, extra: Partial<WatchArticle> = {}): WatchArticle => ({
  id,
  title: `Judul ${id}`,
  url: null,
  outlet: null,
  publishedAt: new Date(iso),
  text: "",
  issueKey: null,
  issueLabel: null,
  sentiment: null,
  jev: false,
  ...extra,
});

describe("parseView", () => {
  it("defaults to the President", () => {
    expect(parseView(undefined)).toBe("presiden");
    expect(parseView("x")).toBe("presiden");
    expect(parseView("wapres")).toBe("wapres");
    expect(parseView("bandingkan")).toBe("bandingkan");
  });
});

describe("personMatcher", () => {
  const officials = ["Prabowo Subianto", "Angga Raka Prabowo", "Gibran Rakabuming Raka"];
  const prabowo = personMatcher("Prabowo Subianto", "Prabowo", officials);

  it("matches the full name and the call name, whole words", () => {
    expect(prabowo("Presiden Prabowo resmikan bendungan")).toBe(true);
    expect(prabowo("prabowo subianto pidato")).toBe(true);
    expect(prabowo("Prabowonomics dibahas")).toBe(false);
  });

  it("does not count another official whose name contains the call name", () => {
    expect(prabowo("Wamenkomdigi Angga Raka Prabowo bicara hoaks")).toBe(false);
    expect(prabowo("Angga Raka Prabowo mendampingi Presiden Prabowo")).toBe(true);
  });
});

describe("newsDay", () => {
  it("names a news day by its closing 07.00 WIB and caps at the last day", () => {
    expect(newsDay(new Date("2026-10-20T06:59:00+07:00"), "2026-10-30")).toBe("2026-10-20");
    expect(newsDay(new Date("2026-10-20T07:00:00+07:00"), "2026-10-30")).toBe("2026-10-21");
    expect(newsDay(new Date("2026-10-22T10:00:00+07:00"), "2026-10-22")).toBe("2026-10-22");
  });
});

describe("netOf / perDay", () => {
  it("nets only labelled articles", () => {
    expect(netOf([{ sentiment: "positif" }, { sentiment: "negatif" }, { sentiment: "negatif" }, { sentiment: null }])).toEqual({
      net: -33,
      n: 3,
    });
    expect(netOf([{ sentiment: null }])).toBeNull();
  });

  it("keeps zero days and hides net below the labelled minimum", () => {
    const rows = [
      art(1, "2026-10-20T08:00:00+07:00", { sentiment: "positif" }),
      art(2, "2026-10-20T09:00:00+07:00", { sentiment: "positif" }),
      art(3, "2026-10-20T10:00:00+07:00", { sentiment: "negatif" }),
      art(4, "2026-10-21T08:00:00+07:00", { sentiment: "negatif" }),
    ];
    expect(perDay(rows, ["2026-10-20", "2026-10-21", "2026-10-22"], "2026-10-22")).toEqual([
      { day: "2026-10-20", mentions: 0, net: null, labelled: 0 },
      { day: "2026-10-21", mentions: 3, net: 33, labelled: 3 },
      { day: "2026-10-22", mentions: 1, net: null, labelled: 1 },
    ]);
  });
});

describe("topIssues / latestArticles", () => {
  it("ranks tagged issues by articles", () => {
    const rows = [
      art(1, "2026-10-20T08:00:00Z", { issueKey: "a", issueLabel: "Aksi" }),
      art(2, "2026-10-20T08:00:00Z", { issueKey: "b", issueLabel: "Bencana" }),
      art(3, "2026-10-20T08:00:00Z", { issueKey: "b", issueLabel: "Bencana" }),
      art(4, "2026-10-20T08:00:00Z"),
    ];
    expect(topIssues(rows, 5)).toEqual([
      { key: "b", label: "Bencana", articles: 2, net: null },
      { key: "a", label: "Aksi", articles: 1, net: null },
    ]);
  });

  it("lists newest first, one per headline", () => {
    const rows = [
      art(1, "2026-10-20T08:00:00Z", { title: "Sama" }),
      art(2, "2026-10-20T09:00:00Z", { title: "sama " }),
      art(3, "2026-10-20T07:00:00Z", { title: "Lain" }),
    ];
    expect(latestArticles(rows, 5).map((r) => r.id)).toEqual([2, 3]);
  });
});

describe("headlines", () => {
  it("states volume, change and top issue from the numbers", () => {
    expect(personHeadline("Presiden", 545, 316, "Demo 20 Okt")).toBe(
      "Presiden disebut di 545 berita, naik 72% dari periode sebelumnya; isu terbanyak: Demo 20 Okt.",
    );
    expect(personHeadline("Wapres", 10, 0, null)).toBe("Wapres disebut di 10 berita.");
    expect(personHeadline("Wapres", 10, null, "MBG")).toBe("Wapres disebut di 10 berita; isu terbanyak: MBG.");
    expect(personHeadline("Wapres", 0, 4, null)).toBe("Belum ada berita yang menyebut Wapres dalam rentang ini.");
  });

  it("compares both", () => {
    expect(compareHeadline(300, 100)).toBe("Presiden disebut di 300 berita, Wapres di 100: 75% sorotan berita keduanya ke Presiden.");
  });
});

describe("compareRows / net per issue", () => {
  const person = (over: Partial<ComparePerson> = {}): ComparePerson => ({
    mentions: 15,
    prevMentions: 4,
    share: 45.5,
    sentiment: { value: 27, source: "sementara", n: 30 },
    issues: [{ key: "2-tahun", label: "2 Tahun", articles: 3, net: -33 }],
    statements: [{ alignment: "sejalan" }, { alignment: "menekan" }],
    ...over,
  });

  it("formats both persons' metrics side by side, with the source of the net value", () => {
    const rows = Object.fromEntries(compareRows(person(), person({ mentions: 5, prevMentions: null, share: null, sentiment: null, issues: [], statements: [] })).map((r) => [r.key, r]));
    expect(rows.mentions).toMatchObject({ presiden: { value: "15" }, wapres: { value: "5" } });
    expect(rows.change).toMatchObject({ presiden: { value: "+275%" }, wapres: { value: "—" } });
    expect(rows.net).toMatchObject({ presiden: { value: "+27", note: "label sementara" }, wapres: { value: "—" } });
    expect(rows.issue).toMatchObject({ numeric: false, presiden: { value: "2 Tahun", note: "3 berita" } });
    expect(rows.off.presiden.value).toBe("1");
    expect(cellText(rows.net.presiden)).toBe("+27 (label sementara)");
  });

  it("gives an issue a net only with enough labelled articles", () => {
    const tagged = (id: number, sentiment: WatchArticle["sentiment"]) => art(id, "2026-10-20T08:00:00Z", { issueKey: "a", issueLabel: "Aksi", sentiment });
    expect(topIssues([tagged(1, "positif"), tagged(2, "negatif")], 5)[0].net).toBeNull();
    expect(topIssues([tagged(1, "positif"), tagged(2, "positif"), tagged(3, "negatif"), tagged(4, null)], 5)[0].net).toBe(33);
  });
});
