import { describe, expect, it } from "vitest";
import {
  abbrActorKey,
  buildActors,
  dice,
  filterActorDb,
  institutionTest,
  issueOptions,
  matchActor,
  officialTest,
  parseProfileQuery,
  riskOf,
  scanMentions,
  statementActorKey,
  toDocs,
  type ArticleText,
  type StatementInput,
} from "./actorDb";

const officials = [
  { slug: "raja-juli-antoni", name: "Raja Juli Antoni", position: "Menteri Kehutanan", institutionAbbr: "Kemenhut", group: "eksekutif_pusat" },
  { slug: "suharyanto", name: "Suharyanto", position: "Kepala BNPB", institutionAbbr: "BNPB", group: "eksekutif_pusat" },
];
const institutions = [
  { abbr: "BNPB", name: "Badan Nasional Penanggulangan Bencana", type: "lembaga" },
  { abbr: "Presiden", name: "Presiden Republik Indonesia", type: "presiden" },
  { abbr: "Malaysia", name: "Pemerintah Malaysia", type: "negara_lain" },
  { abbr: "BI", name: "Bank Indonesia", type: "lembaga" },
];
const st = (p: Partial<StatementInput>): StatementInput => ({
  officialSlug: null,
  speakerName: null,
  speakerPosition: null,
  institutionAbbr: null,
  cluster: "status-karhutla",
  alignment: "netral",
  ...p,
});
const articles: ArticleText[] = [
  { text: "Raja Juli Antoni tinjau karhutla Riau", issueKey: "karhutla" },
  { text: "BNPB kerahkan helikopter; Raja Juli Antoni hadir", issueKey: "karhutla" },
  { text: "Menhut Raja  Juli Antoni bahas MBG", issueKey: "mbg" },
  { text: "Malaysia keluhkan asap", issueKey: "karhutla" },
  { text: "Bank Indonesia tahan suku bunga; BIG data", issueKey: null },
];
const issueLabel = new Map([
  ["karhutla", "Karhutla"],
  ["mbg", "MBG"],
]);

function scan() {
  const docs = toDocs(articles);
  const tests = new Map([
    ...officials.map((o) => [`o:${o.slug}`, officialTest(o)] as const),
    ...institutions.map((i) => [`i:${i.abbr}`, institutionTest(i)] as const),
  ]);
  return scanMentions(tests, docs);
}

describe("mention scan", () => {
  it("matches names as whole words across extra whitespace, and abbreviations case-sensitively", () => {
    const hits = scan();
    expect(hits.get("o:raja-juli-antoni")).toEqual([0, 1, 2]);
    expect(hits.get("i:BNPB")).toEqual([1]);
    expect(hits.get("i:BI")).toEqual([4]); // full name only: "BI" is too short, "BIG" never matches
    expect(hits.has("i:Malaysia")).toBe(false); // countries only by "Pemerintah Malaysia"
    expect(hits.has("o:suharyanto")).toBe(false);
  });
});

describe("statementActorKey", () => {
  const known = new Set(["BNPB"]);
  it("prefers the official, then a known institution, then the printed speaker", () => {
    expect(statementActorKey(st({ officialSlug: "suharyanto", institutionAbbr: "BNPB" }), known)).toBe("o:suharyanto");
    expect(statementActorKey(st({ speakerName: "Juru bicara", institutionAbbr: "BNPB" }), known)).toBe("i:BNPB");
    expect(statementActorKey(st({ speakerName: "NEA Singapura", institutionAbbr: "NEA" }), known)).toBe("n:nea singapura");
    expect(statementActorKey(st({}), known)).toBeNull();
  });
});

describe("riskOf", () => {
  it("is not assessed without statements", () => {
    expect(riskOf({ kontra: 0, netral: 0, pro: 0 }, 10, 10)).toBeNull();
  });
  it("multiplies the kontra share by log mention volume and bands it", () => {
    expect(riskOf({ kontra: 2, netral: 0, pro: 0 }, 50, 50)).toMatchObject({ score: 100, band: "tinggi", kontraShare: 1, volume: 1 });
    const mid = riskOf({ kontra: 1, netral: 1, pro: 0 }, 50, 50);
    expect(mid).toMatchObject({ score: 50, band: "tinggi" });
    expect(riskOf({ kontra: 1, netral: 3, pro: 0 }, 50, 50)?.band).toBe("sedang");
    expect(riskOf({ kontra: 0, netral: 0, pro: 3 }, 50, 50)).toMatchObject({ score: 0, band: "rendah" });
    expect(riskOf({ kontra: 1, netral: 0, pro: 0 }, 0, 50)).toMatchObject({ score: 0, band: "rendah" });
    expect(riskOf({ kontra: 1, netral: 0, pro: 0 }, 0, 0)).toMatchObject({ volume: 0 });
  });
});

describe("buildActors", () => {
  const statements = [
    st({ officialSlug: "raja-juli-antoni", alignment: "menekan" }),
    st({ officialSlug: "raja-juli-antoni", alignment: "sejalan", cluster: "penegakan-hukum" }),
    st({ officialSlug: "raja-juli-antoni", alignment: "menekan", cluster: "unknown" }),
    st({ speakerName: "Petugas BNPB", institutionAbbr: "BNPB", alignment: "sejalan" }),
  ];
  const actors = buildActors({ officials, institutions, statements, articles, hits: scan(), issueLabel });
  const raja = actors.find((a) => a.key === "o:raja-juli-antoni")!;
  const bnpb = actors.find((a) => a.key === "i:BNPB")!;

  it("keeps actors with statements or mentions, most mentioned first (ties: more statements), and drops the Presidency rows", () => {
    expect(actors.map((a) => a.key)).toEqual(["o:raja-juli-antoni", "i:BNPB", "i:BI"]);
  });
  it("classifies stance from statements and counts mentions", () => {
    expect(raja).toMatchObject({ stance: "kontra", statements: 3, mentions: 3, kind: "pejabat", role: "Menteri Kehutanan · Kemenhut" });
    expect(bnpb).toMatchObject({ stance: "pro", statements: 1, mentions: 1, kind: "instansi" });
    expect(actors.find((a) => a.key === "i:BI")).toMatchObject({ stance: "netral", statements: 0, risk: null });
  });
  it("links issues from register clusters and co-mentioned articles, heaviest first", () => {
    expect(raja.issues).toEqual([
      { key: "karhutla", label: "Karhutla", statements: 2, articles: 2 },
      { key: "mbg", label: "MBG", statements: 0, articles: 1 },
    ]);
  });
  it("filters by stance and linked issue", () => {
    expect(filterActorDb(actors, { stance: "kontra", issue: null }).map((a) => a.key)).toEqual(["o:raja-juli-antoni"]);
    expect(filterActorDb(actors, { stance: null, issue: "mbg" }).map((a) => a.key)).toEqual(["o:raja-juli-antoni"]);
    expect(issueOptions(actors)).toEqual([
      { key: "karhutla", label: "Karhutla", n: 2 },
      { key: "mbg", label: "MBG", n: 1 },
    ]);
  });

  it("resolves a typed name exactly, partially, ambiguously or not at all", () => {
    expect(matchActor(actors, "raja juli antoni")).toMatchObject({ kind: "found", actor: { key: "o:raja-juli-antoni" } });
    expect(matchActor(actors, "bnpb")).toMatchObject({ kind: "found", actor: { key: "i:BNPB" } });
    expect(matchActor(actors, "Kehutanan")).toMatchObject({ kind: "found", actor: { key: "o:raja-juli-antoni" } });
    expect(matchActor(actors, "lembaga")).toMatchObject({ kind: "ambiguous" }); // BNPB and BI roles
  });
});

describe("matchActor suggestions", () => {
  const actors = buildActors({ officials, institutions, statements: [], articles, hits: scan(), issueLabel });
  it("suggests close names but never resolves a typo", () => {
    const m = matchActor(actors, "Raja Juli Antony");
    expect(m.kind).toBe("none");
    expect(m.kind === "none" && m.suggestions.map((a) => a.key)).toEqual(["o:raja-juli-antoni"]);
  });
  it("Dice similarity is symmetric and bounded", () => {
    expect(dice("abc", "abc")).toBe(1);
    expect(dice("ab", "cd")).toBe(0);
    expect(dice("a", "a")).toBe(0);
  });
});

describe("parseProfileQuery", () => {
  it("accepts 2–80 characters after trimming", () => {
    expect(parseProfileQuery("  a ")).toBeNull();
    expect(parseProfileQuery(" BNPB  ")).toBe("BNPB");
    expect(parseProfileQuery("x".repeat(81))).toBeNull();
    expect(parseProfileQuery(undefined)).toBeNull();
  });
});

describe("abbrActorKey", () => {
  it("maps the Presidency row to the President official, other abbreviations to the institution", () => {
    const off = [{ slug: "prabowo-subianto", institutionAbbr: "Presiden" }];
    expect(abbrActorKey("Presiden", institutions, off)).toBe("o:prabowo-subianto");
    expect(abbrActorKey("BNPB", institutions, off)).toBe("i:BNPB");
    expect(abbrActorKey("Presiden", institutions, [])).toBe("i:Presiden");
  });
});
