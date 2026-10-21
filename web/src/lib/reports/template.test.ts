import { describe, expect, it } from "vitest";
import { NO_DATA } from "@/lib/format";
import { inlineText, parseMarkdown } from "./markdown";
import { buildDailyDraft, dailyDraftTitle, type EditionDraftData } from "./template";

const full: EditionDraftData = {
  date: "2026-10-20",
  asOf: new Date("2026-10-20T00:30:00Z"),
  headline: "Hari-H 2 tahun",
  summary: "Ringkasan edisi.",
  coverSentence: null,
  statusLevel: "siaga",
  statusNote: "Tidak ada isu Krisis.",
  findings: [{ title: "Perubahan vs 19 Okt", body: "IHSG naik ke posisi kedua." }, { title: "", body: "" }],
  issues: [
    { name: "2 Tahun | Pemerintahan", vm: 91.9, level: "waspada", kontraPct: 41, trigger: "Hari-H" },
    { name: "IHSG/MSCI", vm: 89, level: "siaga", kontraPct: null, trigger: null },
  ],
  arahan: [{ timing: "20 Okt, 09.00 WIB", action: "Pesan Presiden *hari-H*.", actors: ["Mensesneg", "Polri"] }],
};

const byKey = (d: EditionDraftData) => Object.fromEntries(buildDailyDraft(d).map((s) => [s.key, s]));

describe("buildDailyDraft", () => {
  it("builds the five sections from edition data", () => {
    const s = buildDailyDraft(full);
    expect(s.map((x) => x.key)).toEqual(["ringkasan-eksekutif", "temuan-kunci", "isu-teratas", "arahan", "sumber"]);
    expect(s[0].heading).toBe("Hari-H 2 tahun");
    expect(s[0].body_md).toContain("**Status edisi:** Siaga — Tidak ada isu Krisis.");
  });

  it("formats numbers id-ID and leaves missing values as dashes, never estimates", () => {
    const [table] = parseMarkdown(byKey(full)["isu-teratas"].body_md);
    expect(table.type).toBe("table");
    if (table.type !== "table") return;
    const row1 = table.rows[0].map(inlineText);
    expect(row1).toEqual(["1", "2 Tahun | Pemerintahan", "91,9", "Waspada", "41%"]);
    const row2 = table.rows[1].map(inlineText);
    expect(row2.slice(2)).toEqual(["89,0", "Siaga", "—"]);
  });

  it("escapes database text so it cannot inject markdown", () => {
    const [list] = parseMarkdown(byKey(full).arahan.body_md);
    expect(list.type === "list" && list.items.length).toBe(1);
    expect(byKey(full).arahan.body_md).toContain("Pesan Presiden \\*hari-H\\*.");
  });

  it("says 'Belum ada data' when the edition has nothing", () => {
    const s = byKey({ ...full, headline: null, summary: null, statusLevel: null, findings: [], issues: [], arahan: [] });
    expect(s["ringkasan-eksekutif"].heading).toBe("Ringkasan eksekutif");
    expect(s["ringkasan-eksekutif"].body_md).toBe(NO_DATA);
    expect(s["temuan-kunci"].body_md).toBe(NO_DATA);
    expect(s["isu-teratas"].body_md).toBe(NO_DATA);
    expect(s.arahan.body_md).toBe(NO_DATA);
  });

  it("titles the draft with the long WIB date", () => {
    expect(dailyDraftTitle("2026-10-20")).toBe("Daily Brief — Selasa, 20 Oktober 2026");
  });
});
