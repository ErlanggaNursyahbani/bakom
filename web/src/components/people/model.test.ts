import { describe, expect, it } from "vitest";
import {
  abbrSlug,
  activeFilterCount,
  countAlignments,
  countAlignmentsBy,
  filterStatements,
  institutionVmSummary,
  misalignedFirst,
  officialTakeaway,
  parseRegisterFilters,
  peopleTakeaway,
  pickMeasure,
  speakerOf,
  statementClusterLabel,
  statementLinks,
  topInstitutionFor,
  type SentimentRow,
  type StatementRow,
  MISALIGNED_ACTION,
  governors,
  groupSentiment,
  institutionRisk,
  misalignedSeverity,
} from "./model";
import { withParams } from "./url";

function st(over: Partial<StatementRow>): StatementRow {
  return {
    id: 1,
    no: 1,
    date: "2026-10-15",
    officialSlug: null,
    officialName: null,
    speakerName: "Juru bicara",
    speakerPosition: null,
    institutionAbbr: "BNPB",
    cluster: "status-karhutla",
    subtopic: null,
    summary: "Titik api turun",
    alignment: "sejalan",
    isNew: false,
    isTrigger: false,
    periodTag: null,
    responseNet: null,
    responseLabel: null,
    outlets: [],
    url: null,
    urls: [],
    provenance: null,
    avatarPath: null,
    avatarCredit: null,
    avatarSourceUrl: null,
    logoPath: null,
    logoCredit: null,
    logoSourceUrl: null,
    ...over,
  };
}

function sent(over: Partial<SentimentRow>): SentimentRow {
  return {
    scope: "umum",
    netNews: null,
    netComments: null,
    netCommentsLikeWeighted: null,
    n: null,
    note: null,
    provenance: null,
    ...over,
  };
}

describe("alignment counts", () => {
  it("counts each alignment and the total", () => {
    const c = countAlignments([st({ alignment: "sejalan" }), st({ alignment: "menekan" }), st({ alignment: "menekan" })]);
    expect(c).toEqual({
      sejalan: 1,
      perlu_diselaraskan: 0,
      menekan: 2,
      netral: 0,
      total: 3,
    });
  });

  it("groups by key and skips null keys", () => {
    const m = countAlignmentsBy(
      [st({ institutionAbbr: "Polri", alignment: "menekan" }), st({ institutionAbbr: null }), st({ institutionAbbr: "Polri" })],
      (r) => r.institutionAbbr,
    );
    expect([...m.keys()]).toEqual(["Polri"]);
    expect(m.get("Polri")?.total).toBe(2);
  });

  it("finds the institution with the most pressing statements", () => {
    const rows = [
      st({ institutionAbbr: "Polri", alignment: "menekan" }),
      st({ institutionAbbr: "Polri", alignment: "menekan" }),
      st({ institutionAbbr: "Bakom", alignment: "menekan" }),
    ];
    expect(topInstitutionFor(rows, "menekan")).toBe("Polri");
    expect(topInstitutionFor(rows, "netral")).toBeNull();
  });
});

describe("pickMeasure", () => {
  it("prefers the umum scope and keeps news and comments separate", () => {
    const rows = [
      sent({ scope: "mbg", netNews: 65 }),
      sent({ scope: "umum", netNews: -14 }),
      sent({ scope: "karhutla", netComments: -93.8 }),
    ];
    expect(pickMeasure(rows, "netNews")).toEqual({ value: -14, scope: "umum" });
    expect(pickMeasure(rows, "netComments")).toEqual({
      value: -93.8,
      scope: "karhutla",
    });
  });

  it("returns null when no scope has the measure", () => {
    expect(pickMeasure([sent({ netNews: 10 })], "netComments")).toBeNull();
  });

  it("keeps a real zero", () => {
    expect(pickMeasure([sent({ scope: "mbg", netNews: 0 })], "netNews")).toEqual({ value: 0, scope: "mbg" });
  });
});

describe("register filters", () => {
  it("parses valid params and drops invalid ones", () => {
    const f = parseRegisterFilters({
      al: "menekan",
      kl: "status-karhutla",
      baru: "1",
      dari: "2026-10-01",
      sampai: "2026-13-01",
      q: "  asap   kabut ",
      inst: "Polri",
    });
    expect(f).toEqual({
      cluster: "status-karhutla",
      alignment: "menekan",
      isNew: true,
      isTrigger: false,
      from: "2026-10-01",
      to: null,
      q: "asap kabut",
      inst: "Polri",
    });
    expect(activeFilterCount(f)).toBe(6);
  });

  it("rejects an unknown alignment and a cluster with odd characters", () => {
    const f = parseRegisterFilters({ al: "drop table", kl: "<script>" });
    expect(f.alignment).toBeNull();
    expect(f.cluster).toBeNull();
    expect(activeFilterCount(f)).toBe(0);
  });

  it("filters by alignment, flags, date range and search (case-insensitive, outlets included)", () => {
    const rows = [
      st({
        no: 1,
        alignment: "menekan",
        date: "2026-10-10",
        outlets: ["Kompas.com"],
      }),
      st({ no: 2, alignment: "menekan", date: "2026-10-18", isNew: true }),
      st({ no: 3, alignment: "sejalan", date: "2026-10-18", isTrigger: true }),
      st({ no: 4, alignment: "menekan", date: null }),
    ];
    const base = parseRegisterFilters({});
    expect(filterStatements(rows, { ...base, alignment: "menekan" }).map((s) => s.no)).toEqual([1, 2, 4]);
    expect(filterStatements(rows, { ...base, isNew: true }).map((s) => s.no)).toEqual([2]);
    expect(filterStatements(rows, { ...base, isTrigger: true }).map((s) => s.no)).toEqual([3]);
    expect(filterStatements(rows, { ...base, from: "2026-10-15" }).map((s) => s.no)).toEqual([2, 3]);
    expect(filterStatements(rows, { ...base, q: "KOMPAS" }).map((s) => s.no)).toEqual([1]);
  });
});

describe("takeaways", () => {
  it("states the share not yet aligned and the top pressing institution", () => {
    const rows = [
      st({ alignment: "sejalan" }),
      st({ alignment: "perlu_diselaraskan" }),
      st({ alignment: "menekan", institutionAbbr: "Polri" }),
      st({ alignment: "sejalan" }),
    ];
    expect(peopleTakeaway(rows)).toBe("50% pernyataan pejabat belum sejalan; suara yang menekan terbanyak datang dari Polri.");
  });

  it("has an honest empty takeaway", () => {
    expect(peopleTakeaway([])).toMatch(/Belum ada pernyataan/);
  });

  it("contrasts aligned statements with negative comments", () => {
    const c = countAlignments([st({}), st({}), st({ alignment: "netral" })]);
    expect(officialTakeaway("BNPB", c, { value: -72.8, scope: "karhutla" }, null)).toBe(
      "Pernyataan BNPB mayoritas sejalan, tetapi respons komentar publik negatif.",
    );
    expect(officialTakeaway("BNPB", c, { value: 29, scope: "karhutla" }, null)).toBe(
      "Pernyataan BNPB mayoritas sejalan; respons komentar publik positif.",
    );
  });
});

describe("helpers", () => {
  it("labels known clusters and humanizes unknown ones", () => {
    expect(statementClusterLabel("penegakan-hukum")).toBe("Penegakan hukum");
    expect(statementClusterLabel("isu-baru_lain")).toBe("Isu baru lain");
    expect(statementClusterLabel(null)).toBe("Tanpa klaster");
  });

  it("slugs institution abbreviations like series keys", () => {
    expect(abbrSlug("Kemenko Polkam")).toBe("kemenko-polkam");
    expect(abbrSlug("ATR/BPN")).toBe("atr-bpn");
  });

  it("uses the official name, then the printed speaker", () => {
    expect(
      speakerOf({
        officialName: "Suharyanto",
        speakerName: "Kepala BNPB",
        institutionAbbr: "BNPB",
      }),
    ).toBe("Suharyanto");
    expect(
      speakerOf({
        officialName: null,
        speakerName: null,
        institutionAbbr: "Kemenhub",
      }),
    ).toBe("Kemenhub");
  });

  it("dedupes links and drops non-http schemes", () => {
    expect(
      statementLinks({
        url: "https://a.id/x",
        urls: ["https://a.id/x", "javascript:alert(1)", "http://b.id"],
      }),
    ).toEqual(["https://a.id/x", "http://b.id"]);
  });

  it("builds URLs keeping state and removing cleared params", () => {
    expect(withParams("/kl", { d: "2026-10-20", tab: "register", item: "5" }, { item: null, al: "menekan" })).toBe(
      "/kl?al=menekan&d=2026-10-20&tab=register",
    );
  });
});

describe("K/L Watch summaries", () => {
  it("lists only perlu diselaraskan + menekan, menekan and pemicu first, then newest", () => {
    const rows = [
      st({ id: 1, no: 1, alignment: "sejalan" }),
      st({ id: 2, no: 2, alignment: "perlu_diselaraskan", date: "2026-10-19" }),
      st({ id: 3, no: 3, alignment: "perlu_diselaraskan", date: "2026-10-20" }),
      st({ id: 4, no: 4, alignment: "menekan", date: "2026-10-18" }),
      st({ id: 5, no: 5, alignment: "menekan", date: "2026-10-17", isTrigger: true }),
      st({ id: 6, no: 6, alignment: "netral" }),
    ];
    expect(misalignedFirst(rows).map((s) => s.no)).toEqual([5, 4, 3, 2]);
    expect(rows.map((s) => s.no)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("counts measured and high-VM institutions and picks the highest", () => {
    const rows = [
      { abbr: "BNPB", vm: { vm: 85.1, topic: "karhutla" } },
      { abbr: "KPK", vm: { vm: 72, topic: "karhutla" } },
      { abbr: "DPR", vm: { vm: 67.3, topic: "mbg" } },
      { abbr: "BGN", vm: null },
    ];
    expect(institutionVmSummary(rows, 72)).toEqual({ measured: 3, high: 1, top: { abbr: "BNPB", vm: 85.1, topic: "karhutla" } });
    expect(institutionVmSummary([{ abbr: "BGN", vm: null }], 72)).toEqual({ measured: 0, high: 0, top: null });
  });
});

describe("K/L Watch v4.5 helpers", () => {
  it("rates misaligned statements and gives each severity its action", () => {
    expect(misalignedSeverity({ alignment: "menekan", isTrigger: false })).toBe("tinggi");
    expect(misalignedSeverity({ alignment: "perlu_diselaraskan", isTrigger: true })).toBe("tinggi");
    expect(misalignedSeverity({ alignment: "perlu_diselaraskan", isTrigger: false })).toBe("sedang");
    expect(misalignedSeverity({ alignment: "sejalan", isTrigger: true })).toBeNull();
    expect(MISALIGNED_ACTION.tinggi).toContain("6 jam");
  });

  it("derives institution risk from VM tier and statements", () => {
    const cfg = { tierGoldMin: 55, tierRedMin: 72 };
    const none = { menekan: 0, perlu_diselaraskan: 0 };
    expect(institutionRisk({ vm: { vm: 80 }, counts: none }, cfg)).toBe("tinggi");
    expect(institutionRisk({ vm: null, counts: { ...none, menekan: 1 } }, cfg)).toBe("tinggi");
    expect(institutionRisk({ vm: { vm: 60 }, counts: none }, cfg)).toBe("sedang");
    expect(institutionRisk({ vm: { vm: 72 }, counts: none }, cfg)).toBe("sedang");
    expect(institutionRisk({ vm: null, counts: { ...none, perlu_diselaraskan: 2 } }, cfg)).toBe("sedang");
    expect(institutionRisk({ vm: { vm: 40 }, counts: none }, cfg)).toBe("rendah");
  });

  it("averages net per group without blending news and comments", () => {
    const m = (value: number) => ({ value, scope: "karhutla" });
    const out = groupSentiment([
      { group: "eksekutif_pusat", news: null, comments: m(-90) },
      { group: "eksekutif_pusat", news: m(20), comments: m(-60) },
      { group: "daerah", news: null, comments: m(29) },
      { group: "legislatif", news: null, comments: null },
    ]);
    expect(out).toEqual([
      { group: "eksekutif_pusat", label: "Eksekutif pusat", measured: 2, comments: { avg: -75, n: 2 }, news: { avg: 20, n: 1 } },
      { group: "daerah", label: "Daerah", measured: 1, comments: { avg: 29, n: 1 }, news: null },
    ]);
  });

  it("picks governors from ranked mentions", () => {
    expect(governors([{ position: "Gubernur Sumatera Selatan" }, { position: "Menteri Kesehatan" }, { position: null }])).toEqual([
      { position: "Gubernur Sumatera Selatan" },
    ]);
  });
});
