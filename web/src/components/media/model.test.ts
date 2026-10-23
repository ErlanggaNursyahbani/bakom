import { describe, expect, it } from "vitest";
import {
  articleScope,
  buildTrend,
  bulletList,
  chronologyGrid,
  compareOutletTypes,
  heatBin,
  lastNDays,
  latestWithDelta,
  mediaRangeTakeaway,
  mediaTakeaway,
  orderScopes,
  platformLabel,
  rankClusters,
  safeUrl,
  sentimentShares,
  seriesKeysFor,
  socialPost,
  socialWatch,
  volumePerDay,
  type ClusterRow,
  type OutletRow,
  type SocialPostRow,
} from "./model";

function cl(over: Partial<ClusterRow>): ClusterRow {
  return {
    key: "k",
    name: "Klaster",
    scope: "umum",
    issueKey: null,
    window: null,
    sharePct: null,
    score: 0,
    positiveNarrative: null,
    criticalNarrative: null,
    provenance: null,
    ...over,
  };
}

function out(over: Partial<OutletRow>): OutletRow {
  return {
    outlet: "X",
    type: null,
    articles: null,
    score: null,
    volumeRank: null,
    note: null,
    provenance: null,
    ...over,
  };
}

describe("time series helpers", () => {
  it("lists the last n WIB days ending at the edition (across a month boundary)", () => {
    expect(lastNDays("2026-11-02", 4)).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  });

  it("keeps missing days as null instead of interpolating", () => {
    const t = buildTrend(
      ["2026-10-18", "2026-10-19", "2026-10-20"],
      [{ day: "2026-10-20", value: 29 }],
      [{ day: "2026-10-18", value: 3800 }],
    );
    expect(t).toEqual([
      { day: "2026-10-18", score: null, volume: 3800 },
      { day: "2026-10-19", score: null, volume: null },
      { day: "2026-10-20", score: 29, volume: null },
    ]);
  });

  it("returns the latest value with its delta vs the previous point", () => {
    expect(
      latestWithDelta([
        { day: "2026-10-20", value: 29 },
        { day: "2026-10-19", value: 40 },
      ]),
    ).toEqual({ value: 29, day: "2026-10-20", delta: -11 });
    expect(latestWithDelta([{ day: "2026-10-20", value: 29 }])).toEqual({
      value: 29,
      day: "2026-10-20",
      delta: null,
    });
    expect(latestWithDelta([])).toBeNull();
  });

  it("maps scopes to their series keys with a convention fallback", () => {
    expect(seriesKeysFor("mbg").volume).toBe("mbg-volume-medsos-harian");
    expect(seriesKeysFor("kopdes").score).toBe("kopdes-score-narasi-harian");
  });

  it("orders umum first", () => {
    expect(orderScopes(["mbg", "umum", "karhutla", "mbg"])).toEqual(["umum", "karhutla", "mbg"]);
  });
});

describe("clusters", () => {
  it("ranks most positive first and puts unscored last", () => {
    const r = rankClusters([cl({ name: "A", score: -28 }), cl({ name: "B", score: null }), cl({ name: "C", score: 60 })]);
    expect(r.map((c) => c.name)).toEqual(["C", "A", "B"]);
  });

  it("names the two most negative clusters in the takeaway", () => {
    const clusters = [
      cl({ name: "Karhutla", score: -28 }),
      cl({ name: "Korupsi", score: -22 }),
      cl({ name: "Wapres", score: -16 }),
      cl({ name: "Layanan", score: 60 }),
    ];
    expect(mediaTakeaway("umum", 29, clusters)).toBe("Narasi berita daring nasional positif; tekanan terbesar dari Karhutla.");
    expect(mediaTakeaway("mbg", 3, [cl({ score: 10 })])).toBe("Narasi berita MBG/BGN berimbang; tidak ada klaster yang bernada negatif.");
    expect(mediaTakeaway("umum", null, [])).toBe("Narasi berita daring nasional; klaster narasi belum ada data.");
  });
});

describe("outlets", () => {
  it("compares media types by mean score, uncategorised last", () => {
    const rows = [
      out({ type: "publik", score: 46 }),
      out({ type: "publik", score: 45 }),
      out({ type: "nasional_swasta", score: -7 }),
      out({ type: null, score: 10 }),
      out({ type: "nasional_swasta", score: null }),
    ];
    expect(compareOutletTypes(rows)).toEqual([
      { type: "publik", label: "Media publik", outlets: 2, meanScore: 45.5 },
      {
        type: "nasional_swasta",
        label: "Nasional swasta",
        outlets: 2,
        meanScore: -7,
      },
      { type: null, label: "Belum dikategorikan", outlets: 1, meanScore: 10 },
    ]);
  });
});

describe("articles", () => {
  it("scopes an article by its cluster, then its issue, else umum", () => {
    expect(articleScope({ clusterScope: "mbg", issueKey: null }, ["umum", "mbg"])).toBe("mbg");
    expect(articleScope({ clusterScope: null, issueKey: "mbg" }, ["umum", "mbg"])).toBe("mbg");
    expect(articleScope({ clusterScope: null, issueKey: "karhutla" }, ["umum", "mbg"])).toBe("umum");
  });

  it("cleans bullets and refuses non-http links", () => {
    expect(bulletList(["  a ", 3, "", "b"])).toEqual(["a", "b"]);
    expect(bulletList({ a: 1 })).toEqual([]);
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://kompas.id/x")).toBe("https://kompas.id/x");
  });
});

describe("date range", () => {
  const perDay = [
    { date: "2026-10-16", articles: 40 },
    { date: "2026-10-18", articles: 90 },
    { date: "2026-10-19", articles: 90 },
  ];

  it("keeps days without articles as gaps, never zeros", () => {
    expect(volumePerDay(["2026-10-16", "2026-10-17", "2026-10-18"], perDay)).toEqual([
      { date: "2026-10-16", articles: 40 },
      { date: "2026-10-17", articles: null },
      { date: "2026-10-18", articles: 90 },
    ]);
  });

  it("names the busiest day (earliest on a tie) and the most active outlet, without numbers", () => {
    expect(mediaRangeTakeaway(perDay, [{ outlet: "Detik" }])).toBe("Pemberitaan memuncak pada Minggu, 18 Okt; Detik paling banyak menulis.");
    expect(mediaRangeTakeaway([perDay[0]], [])).toBe("Berita hanya tercatat pada Jumat, 16 Okt; media penulisnya belum tercatat.");
    expect(mediaRangeTakeaway([], [])).toBe("Belum ada berita pipeline dalam rentang ini.");
  });
});

describe("sentimentShares", () => {
  it("splits the labelled articles and flags small samples", () => {
    const [a, b] = sentimentShares([
      { key: "b", label: "B", total: 50, pos: 1, neu: 1, neg: 2, interim: 0 },
      { key: "a", label: "A", total: 20, pos: 6, neu: 2, neg: 2, interim: 0 },
    ]);
    expect(a).toMatchObject({ key: "a", labelled: 10, pos: 60, neu: 20, neg: 20, net: 40, small: false });
    expect(b).toMatchObject({ key: "b", labelled: 4, net: -25, small: true });
  });

  it("returns nulls, not zeros, when nothing is labelled", () => {
    expect(sentimentShares([{ key: "x", label: "X", total: 9, pos: 0, neu: 0, neg: 0, interim: 0 }])[0]).toMatchObject({
      labelled: 0,
      pos: null,
      net: null,
      small: true,
    });
  });
});

describe("chronologyGrid", () => {
  const days = ["2026-10-20", "2026-10-21", "2026-10-22"];
  it("keeps days without any pipeline article as gaps and zero-fills covered days", () => {
    const rows = chronologyGrid(
      days,
      [
        { issueKey: "a", label: "A", date: "2026-10-21", articles: 5 },
        { issueKey: "a", label: "A", date: "2026-10-22", articles: 9 },
        { issueKey: "b", label: "B", date: "2026-10-22", articles: 2 },
      ],
      10,
    );
    expect(rows[0]).toMatchObject({ key: "a", cells: [null, 5, 9], total: 14, peak: "2026-10-22" });
    expect(rows[1]).toMatchObject({ key: "b", cells: [null, 0, 2], total: 2 });
  });

  it("keeps only the busiest issues", () => {
    const rows = chronologyGrid(
      days,
      [
        { issueKey: "a", label: "A", date: "2026-10-20", articles: 1 },
        { issueKey: "b", label: "B", date: "2026-10-20", articles: 3 },
      ],
      1,
    );
    expect(rows.map((r) => r.key)).toEqual(["b"]);
  });
});

describe("heatBin", () => {
  it("bins against the busiest cell", () => {
    expect([null, 0, 1, 25, 50, 100].map((v) => heatBin(v, 100))).toEqual([0, 0, 1, 1, 2, 4]);
  });
});

function sp(over: Partial<SocialPostRow>): SocialPostRow {
  return {
    id: 1,
    platform: "tiktok",
    url: "https://www.tiktok.com/embed/v2/1",
    text: "Antre MBG",
    authorHandle: null,
    authorVerified: false,
    publishedAt: new Date("2026-10-22T03:00:00Z"),
    likes: 120,
    comments: 8,
    shares: 5,
    views: 4000,
    issueKey: "mbg",
    issueLabel: "MBG",
    ...over,
  };
}

describe("socialPost", () => {
  it("shows a citizen as 'Akun warga' and sums engagement", () => {
    const p = socialPost(sp({}));
    expect(p.author).toBe("Akun warga");
    expect(p.engagement).toBe(133);
    expect(p.views).toBe(4000);
    expect(p.issueLabel).toBe("MBG");
  });

  it("keeps the handle of a verified or allowlisted account", () => {
    expect(socialPost(sp({ authorHandle: "kemenkeuri", authorVerified: true })).author).toBe("@kemenkeuri");
  });

  it("treats missing metrics as unknown, not zero, and drops unsafe links", () => {
    const p = socialPost(sp({ likes: null, comments: null, shares: null, url: "javascript:alert(1)", issueKey: null }));
    expect(p.engagement).toBeNull();
    expect(p.url).toBeNull();
    expect(p.issueLabel).toBeNull();
    expect(socialPost(sp({ likes: null, comments: 2, shares: null })).engagement).toBe(2);
  });
});

describe("platformLabel", () => {
  it("names every platform the Apify connector writes", () => {
    expect(["x", "facebook", "youtube", "threads", "tiktok", "instagram"].map(platformLabel)).toEqual([
      "X",
      "Facebook",
      "YouTube",
      "Threads",
      "TikTok",
      "Instagram",
    ]);
    expect(platformLabel("mastodon")).toBe("mastodon");
  });
});

describe("socialPost on the new platforms", () => {
  it("keeps handle-free links and treats a missing share count as unknown", () => {
    const x = socialPost(sp({ platform: "x", url: "https://x.com/i/web/status/1850001" }));
    expect(x.url).toBe("https://x.com/i/web/status/1850001");
    expect(x.author).toBe("Akun warga");
    const yt = socialPost(sp({ platform: "youtube", shares: null, likes: 210, comments: 33 }));
    expect(yt.engagement).toBe(243);
    expect(socialPost(sp({ platform: "facebook", url: null })).url).toBeNull();
  });
});

describe("socialWatch", () => {
  it("totals per platform, busiest first", () => {
    const w = socialWatch(
      [
        { platform: "instagram", posts: 3, tagged: 1 },
        { platform: "tiktok", posts: 7, tagged: 4 },
        { platform: "x", posts: 7, tagged: 2 },
        { platform: "threads", posts: 1, tagged: 0 },
      ],
      [sp({})],
    );
    expect(w.total).toBe(18);
    expect(w.tagged).toBe(7);
    expect(w.platforms.map((p) => p.platform)).toEqual(["tiktok", "x", "instagram", "threads"]);
    expect(w.top).toHaveLength(1);
  });

  it("is empty for an empty window", () => {
    expect(socialWatch([], [])).toEqual({ total: 0, tagged: 0, platforms: [], top: [] });
  });
});
