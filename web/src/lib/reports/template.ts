/**
 * Template-based Daily Brief draft built only from stored edition data (pure, no LLM).
 * Missing values are written as "Belum ada data" — never estimated.
 */
import { fmtDateLong, fmtDateTime, fmtNumber, fmtPercent, NO_DATA } from "@/lib/format";
import { LEVEL_LABEL, type Level } from "@/lib/viral";
import { mdEscape } from "./markdown";

export interface BriefSection {
  key: string;
  heading: string;
  body_md: string;
}

export interface EditionDraftData {
  date: string;
  asOf: Date | null;
  headline: string | null;
  summary: string | null;
  coverSentence: string | null;
  statusLevel: Level | null;
  statusNote: string | null;
  findings: { title?: unknown; body?: unknown }[];
  issues: { name: string; vm: number | null; level: Level | null; kontraPct: number | null; trigger: string | null }[];
  arahan: { timing: string | null; action: string; actors: string[] }[];
}

/** Top issues listed in the draft. */
export const TOP_ISSUES = 5;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function dailyDraftTitle(date: string): string {
  return `Daily Brief — ${fmtDateLong(date)}`;
}

export function buildDailyDraft(d: EditionDraftData): BriefSection[] {
  const asOf = d.asOf ? fmtDateTime(d.asOf) : NO_DATA;

  const ringkasan = [
    text(d.summary) ?? text(d.coverSentence) ?? NO_DATA,
    d.statusLevel ? `**Status edisi:** ${LEVEL_LABEL[d.statusLevel]}${d.statusNote ? ` — ${d.statusNote}` : ""}` : null,
  ];

  const findings = d.findings
    .map((f) => ({ title: text(f.title), body: text(f.body) }))
    .filter((f) => f.title || f.body)
    .map((f, i) => `${i + 1}. ${f.title ? `**${mdEscape(f.title)}**${f.body ? " — " : ""}` : ""}${f.body ? mdEscape(f.body) : ""}`);

  const top = d.issues.slice(0, TOP_ISSUES);
  const issueTable = top.length
    ? [
        "| # | Isu | Viral Meter | Level | % kontra |",
        "|---:|---|---:|---|---:|",
        ...top.map(
          (s, i) =>
            `| ${i + 1} | ${mdEscape(s.name)} | ${fmtNumber(s.vm, { digits: 1 })} | ${s.level ? LEVEL_LABEL[s.level] : "—"} | ${fmtPercent(s.kontraPct, { digits: 0 })} |`,
        ),
      ].join("\n")
    : NO_DATA;
  const triggers = top
    .filter((s) => text(s.trigger))
    .map((s) => `- **${mdEscape(s.name)}:** ${mdEscape(s.trigger!)}`);

  const arahan = d.arahan.map((r, i) => {
    const actors = r.actors.length ? ` _${mdEscape(r.actors.join(" · "))}_` : "";
    return `${i + 1}. ${r.timing ? `**${mdEscape(r.timing)}** — ` : ""}${mdEscape(r.action)}${actors}`;
  });

  return [
    {
      key: "ringkasan-eksekutif",
      heading: text(d.headline) ?? "Ringkasan eksekutif",
      body_md: ringkasan.filter(Boolean).join("\n\n"),
    },
    { key: "temuan-kunci", heading: "Temuan kunci", body_md: findings.length ? findings.join("\n") : NO_DATA },
    {
      key: "isu-teratas",
      heading: "Isu teratas menurut Viral Meter",
      body_md: [issueTable, triggers.length ? `### Pemicu\n${triggers.join("\n")}` : null].filter(Boolean).join("\n\n"),
    },
    { key: "arahan", heading: "Arahan tindakan Bakom (P1)", body_md: arahan.length ? arahan.join("\n") : NO_DATA },
    {
      key: "sumber",
      heading: "Sumber data",
      body_md: `_Disusun otomatis dari data edisi ${fmtDateLong(d.date)}; data per ${asOf}. Periksa dan lengkapi sebelum diajukan._`,
    },
  ];
}
