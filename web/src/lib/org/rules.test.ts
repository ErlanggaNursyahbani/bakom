import { describe, expect, it } from "vitest";
import {
  arahanDrafts,
  dueAt,
  mergeItems,
  programDrafts,
  reportDrafts,
  statementDrafts,
  suggestUnits,
  toItem,
  type StatementRow,
} from "./rules";

const wib = (d: Date) =>
  d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16);

describe("suggestUnits (v4.5 keyword rules)", () => {
  it("sends coordination across K/L to Integration, with the K/L bonus", () => {
    expect(
      suggestUnits(
        "Selaraskan pernyataan Kemenhut dengan posisi pusat.",
        "kl",
        "P2",
        "Humas Kemenhut",
      ).pic,
    ).toBe("integrasi");
    // No keyword at all: the K/L source bonus alone still decides.
    expect(suggestUnits("Tindak lanjuti.", "kl", "P2", null).pic).toBe(
      "integrasi",
    );
  });

  it("sends messaging to Narrative and data work to Insights", () => {
    expect(
      suggestUnits(
        "Klarifikasi pesan soal gaji ASN, jelaskan dengan bahasa sederhana.",
        "isu",
        "P2",
        null,
      ).pic,
    ).toBe("narasi");
    expect(
      suggestUnits("Pantau data hotspot dan amplifikasi.", "isu", "P2", null)
        .pic,
    ).toBe("insight");
    expect(
      suggestUnits("Susun KPI dan evaluasi dampak kampanye.", "isu", "P3", null)
        .pic,
    ).toBe("evaluasi");
  });

  it("falls back to Insights + Narrative when nothing matches, and Narrative gets Insights as support", () => {
    expect(suggestUnits("Tindak lanjuti.", "isu", "P2", null)).toEqual({
      pic: "insight",
      support: ["narasi"],
    });
    expect(suggestUnits("Perjelas pesan.", "isu", "P2", null)).toEqual({
      pic: "narasi",
      support: ["insight"],
    });
  });

  it("breaks ties in the fixed order Integration, Narrative, Planning, Insights, Measurement", () => {
    // one coordination hit, one message hit
    expect(suggestUnits("Koordinasi pesan.", "isu", "P2", null)).toEqual({
      pic: "integrasi",
      support: ["narasi"],
    });
  });

  it("gives Planning the urgent-Presiden bonus and keeps at most two supporting units", () => {
    const s = suggestUnits(
      "Sampaikan pesan dan pantau data.",
      "arahan",
      "P1",
      "Presiden, Mensesneg",
    );
    expect(s.pic).toBe("perencanaan"); // Presiden keyword (1) + bonus (2) = 3 > narasi 2
    expect(s.support).toEqual(["narasi", "insight"]);
    expect(
      suggestUnits(
        "Sampaikan pesan dan pantau data.",
        "arahan",
        "P2",
        "Presiden, Mensesneg",
      ).pic,
    ).toBe("narasi");
  });
});

describe("dueAt (SLA from the edition date 08.00 WIB)", () => {
  it("adds 6 / 48 / 168 hours by urgency", () => {
    expect(wib(dueAt("2026-10-20", "P1", null))).toBe("2026-10-20 14:00");
    expect(wib(dueAt("2026-10-20", "P2", "20–21 Okt"))).toBe(
      "2026-10-22 08:00",
    );
    expect(wib(dueAt("2026-10-20", "P3", "Mingguan"))).toBe("2026-10-27 08:00");
  });

  it("applies the 'kapan' overrides: sore/malam (P1 only), 10.00, 24 jam", () => {
    expect(wib(dueAt("2026-10-20", "P1", "Selasa sore"))).toBe(
      "2026-10-20 19:00",
    );
    expect(wib(dueAt("2026-10-20", "P2", "Selasa sore"))).toBe(
      "2026-10-22 08:00",
    );
    expect(wib(dueAt("2026-10-20", "P1", "20 Okt, 10.00 WIB, harian"))).toBe(
      "2026-10-20 10:00",
    );
    expect(wib(dueAt("2026-10-20", "P2", "24 jam"))).toBe("2026-10-21 08:00");
  });
});

describe("derivation", () => {
  it("turns Arahan into actions keyed by recommendation id", () => {
    const [d] = arahanDrafts([
      {
        id: 541,
        action: "Pesan Presiden hari-H.",
        actors: ["Mensesneg", "Polri"],
        timing: "20 Okt",
        priority: "P1",
        issueLabel: "2 Tahun",
      },
    ]);
    expect(d).toMatchObject({
      source: "arahan",
      sourceRef: "541",
      informed: "Mensesneg, Polri",
      whenText: "20 Okt",
      isu: "2 Tahun",
    });
  });

  it("groups K/L statements per institution; government only for 'perlu diselaraskan'", () => {
    const row = (o: Partial<StatementRow>): StatementRow => ({
      institutionAbbr: "KLH",
      institutionType: "kementerian",
      alignment: "perlu_diselaraskan",
      subtopic: "Status bencana",
      isNew: false,
      isTrigger: false,
      ...o,
    });
    const drafts = statementDrafts([
      row({}),
      row({ subtopic: "Sanksi" }),
      row({ institutionAbbr: "DPR", institutionType: "legislatif" }), // not government: skipped
      row({
        institutionAbbr: "DPR",
        institutionType: "legislatif",
        alignment: "menekan",
      }),
      row({
        institutionAbbr: "Singapura",
        institutionType: "negara_lain",
        alignment: "menekan",
        isTrigger: true,
      }),
      row({ alignment: "sejalan" }),
      row({ institutionAbbr: null }),
    ]);
    expect(drafts.map((d) => d.sourceRef)).toEqual([
      "menekan:Singapura",
      "perlu_diselaraskan:KLH",
      "menekan:DPR",
    ]);
    expect(drafts[0]).toMatchObject({
      priority: "P1",
      whenText: "< 6 jam",
      informed: "Kemlu",
    });
    expect(drafts[1]).toMatchObject({
      what: "Selaraskan 2 pernyataan KLH soal Status bencana; Sanksi dengan posisi pusat.",
      informed: "Humas KLH",
      priority: "P2",
    });
    expect(drafts[2].informed).toBe("Humas K/L terkait");
  });

  it("takes only Siaga/Krisis programs, urgent above VM 72", () => {
    const base = {
      arahanActors: null,
      responsibleKl: ["BGN"],
      arahanAction: null,
    };
    const drafts = programDrafts([
      { ...base, programKey: "a", name: "A", level: "waspada", vm: 90 },
      { ...base, programKey: "b", name: "B", level: "siaga", vm: 66 },
      {
        ...base,
        programKey: "c",
        name: "C",
        level: "siaga",
        vm: 75,
        arahanAction: "Jelaskan.",
        arahanActors: ["Menkop"],
      },
    ]);
    expect(drafts.map((d) => [d.sourceRef, d.priority, d.informed])).toEqual([
      ["c", "P1", "Menkop"],
      ["b", "P2", "BGN"],
    ]);
    expect(drafts[0].what).toBe("Program C (Siaga): Jelaskan.");
  });

  it("has the five report outputs with fixed units", () => {
    const items = reportDrafts().map((d) => toItem(d, "2026-10-20"));
    expect(items.map((i) => [i.sourceRef, i.pic, i.support])).toEqual([
      ["daily", "insight", ["narasi", "perencanaan"]],
      ["flash", "insight", ["narasi", "perencanaan"]],
      ["presiden", "narasi", ["insight"]],
      ["program", "evaluasi", ["insight"]],
      ["kl", "integrasi", ["insight"]],
    ]);
  });
});

describe("mergeItems", () => {
  const d = (ref: string, priority: "P1" | "P2" | "P3") =>
    toItem(
      {
        source: "kl",
        sourceRef: ref,
        what: `aksi ${ref}`,
        informed: null,
        whenText: null,
        isu: null,
        priority,
      },
      "2026-10-20",
    );

  it("lets stored rows override the suggestion, adds stored-only rows, most urgent first", () => {
    const stored = [
      {
        ...d("b", "P2"),
        id: 7,
        pic: "evaluasi" as const,
        support: [],
        status: "selesai" as const,
        auto: false,
      },
      { ...d("x", "P1"), id: 8, source: "isu" as const, what: "dari Tugaskan" },
    ];
    const out = mergeItems([d("a", "P3"), d("b", "P2")], stored);
    expect(out.map((i) => i.sourceRef)).toEqual(["x", "b", "a"]);
    expect(out[1]).toMatchObject({
      id: 7,
      pic: "evaluasi",
      status: "selesai",
      auto: false,
      what: "aksi b",
    });
    expect(out[2]).toMatchObject({ id: null, status: "baru", auto: true });
  });
});
