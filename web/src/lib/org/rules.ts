/**
 * Organisasi Deputi I: which unit takes an action (PIC suggestion), its deadline, and the actions an edition's
 * data asks for. Pure and client-safe; the rules follow COMINT v4.5 (mod-org.js) applied to our real data.
 */
import type { UnitKey } from "./units";

export type Priority = "P1" | "P2" | "P3";
export const SOURCES = ["arahan", "isu", "kl", "program", "laporan"] as const;
export type OrgSource = (typeof SOURCES)[number];
export const STATUSES = ["baru", "dikerjakan", "selesai"] as const;
export type OrgStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<OrgStatus, string> = {
  baru: "Baru",
  dikerjakan: "Dikerjakan",
  selesai: "Selesai",
};
export const SOURCE_LABEL: Record<OrgSource, string> = {
  arahan: "Arahan",
  isu: "Isu kritis",
  kl: "K/L",
  program: "Program",
  laporan: "Report",
};
/** Shown instead of the priority code, which v4.4 removed from this module. */
export const SLA_LABEL: Record<Priority, string> = {
  P1: "≤ 6 jam · hari ini",
  P2: "24–72 jam",
  P3: "≤ 7 hari · pantau",
};

/** Scope keywords per unit (PDF §3.2–3.6). Each match counts once. */
const KEYWORDS: Record<UnitKey, RegExp> = {
  integrasi:
    /bersama|lintas|satu suara|satu pintu|koordinasi|seluruh K\/L|K\/L dan pemda|pemda|protokol|eskalasi|selaras|pejabat non|pernyataan pejabat|satu set data/gi,
  narasi:
    /positioning|pesan|narasi|klarifikasi|jelaskan|sampaikan|bahasa|FAQ|kisah|jangan|hindari|tagar|talking|diksi|melabeli|akui/gi,
  perencanaan:
    /agenda|kalender|jadwal|umumkan|rencana|skenario|urutan|tahun ketiga|undang dialog|dialog|Presiden|pimpinan|Kepala Bakom|keputusan|status bencana/gi,
  insight:
    /data|pantau|monitor|update|early|deteksi|aktor|amplifikasi|riset|insight|pre-bunking|viral/gi,
  evaluasi: /KPI|indikator|evaluasi|dampak|ukur|target/gi,
};
/** Tie-break order. */
const ORDER: UnitKey[] = [
  "integrasi",
  "narasi",
  "perencanaan",
  "insight",
  "evaluasi",
];

/** Suggested PIC (Responsible) and up to two supporting units (Consulted) for an action. */
export function suggestUnits(
  what: string,
  source: OrgSource,
  priority: Priority,
  informed: string | null,
): { pic: UnitKey; support: UnitKey[] } {
  const text = `${what} ${informed ?? ""}`;
  const score = Object.fromEntries(
    ORDER.map((k) => [k, text.match(KEYWORDS[k])?.length ?? 0]),
  ) as Record<UnitKey, number>;
  if (source === "kl") score.integrasi += 3;
  if (source === "program") score.perencanaan += 1;
  if (source === "laporan") score.insight += 1;
  if (priority === "P1" && /Presiden/.test(informed ?? ""))
    score.perencanaan += 2;
  const ranked = [...ORDER].sort(
    (a, b) => score[b] - score[a] || ORDER.indexOf(a) - ORDER.indexOf(b),
  );
  const pic = score[ranked[0]] > 0 ? ranked[0] : "insight";
  const support = ranked.filter((k) => k !== pic && score[k] > 0).slice(0, 2);
  if (!support.length) support.push(pic === "narasi" ? "insight" : "narasi");
  return { pic, support };
}

const SLA_HOURS: Record<Priority, number> = { P1: 6, P2: 48, P3: 168 };

/** Deadline: the edition date 08.00 WIB + the SLA hours, with the old site's overrides from the "kapan" text. */
export function dueAt(
  editionDate: string,
  priority: Priority,
  whenText: string | null,
): Date {
  const when = whenText ?? "";
  let hours = SLA_HOURS[priority];
  if (/sore|malam/i.test(when) && priority === "P1") hours = 11;
  if (/10\.00/.test(when)) hours = 2;
  if (/^24 jam/.test(when)) hours = 24;
  return new Date(
    Date.parse(`${editionDate}T08:00:00+07:00`) + hours * 3_600_000,
  );
}

/** One action as the matrix shows it. Derived rows have `id` null until someone assigns or updates them. */
export interface OrgItem {
  id: number | null;
  editionDate: string;
  source: OrgSource;
  sourceRef: string;
  what: string;
  informed: string | null;
  whenText: string | null;
  isu: string | null;
  priority: Priority;
  pic: UnitKey;
  support: UnitKey[];
  dueAt: Date;
  status: OrgStatus;
  /** true = PIC is the automatic suggestion; false = set with Tugaskan. */
  auto: boolean;
}

export type Draft = Pick<
  OrgItem,
  "source" | "sourceRef" | "what" | "informed" | "whenText" | "isu" | "priority"
> &
  Partial<Pick<OrgItem, "pic" | "support">>;

/** A derived action with its suggested units, deadline and default status. */
export function toItem(d: Draft, editionDate: string): OrgItem {
  const s = suggestUnits(d.what, d.source, d.priority, d.informed);
  return {
    id: null,
    editionDate,
    ...d,
    pic: d.pic ?? s.pic,
    support: d.support ?? s.support,
    dueAt: dueAt(editionDate, d.priority, d.whenText),
    status: "baru",
    auto: true,
  };
}

// ---------------------------------------------------------------- derivation from the edition's data

export interface ArahanRow {
  id: number;
  action: string;
  actors: string[];
  timing: string | null;
  priority: Priority;
  issueLabel: string | null;
}

/** The Daily Brief's Arahan (product daily, kind arahan_ringkas). */
export const arahanDrafts = (rows: ArahanRow[]): Draft[] =>
  rows.map((r) => ({
    source: "arahan",
    sourceRef: String(r.id),
    what: r.action,
    informed: r.actors.join(", ") || null,
    whenText: r.timing,
    isu: r.issueLabel,
    priority: r.priority,
  }));

export interface StatementRow {
  institutionAbbr: string | null;
  institutionType: string | null;
  alignment: string;
  subtopic: string | null;
  isNew: boolean;
  isTrigger: boolean;
}

/** Government speakers whose statements Bakom can align with the central position (not DPR or other countries). */
const GOVERNMENT = new Set([
  "kementerian",
  "kemenko",
  "lembaga",
  "pemda",
  "aparat",
  "presiden",
  "bumn",
]);

/**
 * K/L statements: one action per institution for "perlu diselaraskan" (government only) and one per institution
 * for "menekan" (any speaker). A new or trigger statement makes it urgent.
 */
export function statementDrafts(rows: StatementRow[]): Draft[] {
  const groups = new Map<
    string,
    {
      abbr: string;
      type: string | null;
      alignment: string;
      n: number;
      urgent: boolean;
      topics: Set<string>;
    }
  >();
  for (const r of rows) {
    if (!r.institutionAbbr) continue;
    const align =
      r.alignment === "menekan" ||
      (r.alignment === "perlu_diselaraskan" &&
        GOVERNMENT.has(r.institutionType ?? ""));
    if (!align) continue;
    const key = `${r.alignment}:${r.institutionAbbr}`;
    const g = groups.get(key) ?? {
      abbr: r.institutionAbbr,
      type: r.institutionType,
      alignment: r.alignment,
      n: 0,
      urgent: false,
      topics: new Set(),
    };
    g.n += 1;
    g.urgent ||= r.isNew || r.isTrigger;
    if (r.subtopic) g.topics.add(r.subtopic);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .sort(([, a], [, b]) => Number(b.urgent) - Number(a.urgent) || b.n - a.n)
    .map(([key, g]) => {
      const topics = [...g.topics].join("; ");
      const soal = topics ? ` soal ${topics}` : "";
      const pressing = g.alignment === "menekan";
      return {
        source: "kl",
        sourceRef: key,
        what: pressing
          ? `Siapkan respons atas ${g.n} pernyataan menekan dari ${g.abbr}${soal}.`
          : `Selaraskan ${g.n} pernyataan ${g.abbr}${soal} dengan posisi pusat.`,
        informed: pressing
          ? g.type === "negara_lain"
            ? "Kemlu"
            : "Humas K/L terkait"
          : `Humas ${g.abbr}`,
        whenText: g.urgent ? "< 6 jam" : "24 jam",
        isu: pressing ? "Pernyataan menekan" : "Perlu diselaraskan",
        priority: g.urgent ? "P1" : "P2",
      };
    });
}

export interface ProgramRow {
  programKey: string;
  name: string;
  level: string | null;
  vm: number | null;
  /** The Daily Brief's arahan_isu for the program's issue, when there is one. */
  arahanAction: string | null;
  arahanActors: string[] | null;
  responsibleKl: string[] | null;
}

/** Programs at Siaga or Krisis, highest Viral Meter first. */
export function programDrafts(rows: ProgramRow[]): Draft[] {
  return rows
    .filter((r) => r.level === "siaga" || r.level === "krisis")
    .sort((a, b) => (b.vm ?? 0) - (a.vm ?? 0))
    .map((r) => {
      const urgent = r.level === "krisis" || (r.vm ?? 0) > 72;
      const level = r.level === "krisis" ? "Krisis" : "Siaga";
      return {
        source: "program",
        sourceRef: r.programKey,
        what: r.arahanAction
          ? `Program ${r.name} (${level}): ${r.arahanAction}`
          : `Program ${r.name} berstatus ${level}: siapkan respons komunikasi bersama K/L penanggung jawab.`,
        informed:
          (r.arahanActors?.length ? r.arahanActors : r.responsibleKl)?.join(
            ", ",
          ) || null,
        whenText: urgent ? "Hari ini" : "24–72 jam",
        isu: r.name,
        priority: urgent ? "P1" : "P2",
      };
    });
}

/** Report outputs, one per quick report (ids match the ⌘K "Report cepat" and /laporan?cepat=). */
const REPORTS: {
  id: string;
  name: string;
  pic: UnitKey;
  priority: Priority;
  when: string;
}[] = [
  {
    id: "daily",
    name: "Daily Brief",
    pic: "insight",
    priority: "P1",
    when: "Setiap hari · 07.15 WIB",
  },
  {
    id: "flash",
    name: "Flash isu",
    pic: "insight",
    priority: "P2",
    when: "Bila ada lonjakan isu",
  },
  {
    id: "presiden",
    name: "President & VP Watch",
    pic: "narasi",
    priority: "P2",
    when: "Harian · sebelum agenda pimpinan",
  },
  {
    id: "program",
    name: "Program Prioritas",
    pic: "evaluasi",
    priority: "P3",
    when: "Mingguan",
  },
  {
    id: "kl",
    name: "K/L Watch",
    pic: "integrasi",
    priority: "P3",
    when: "Mingguan · rapat koordinasi",
  },
];

export const reportDrafts = (): Draft[] =>
  REPORTS.map((r) => ({
    source: "laporan",
    sourceRef: r.id,
    what: `Terbitkan & review output "${r.name}" dari Generate Report; distribusikan ke pimpinan/divisi taktis.`,
    informed: "Pimpinan · Divisi Taktis",
    whenText: r.when,
    isu: r.name,
    priority: r.priority,
    pic: r.pic,
    support: r.pic === "insight" ? ["narasi", "perencanaan"] : ["insight"],
  }));

// ---------------------------------------------------------------- merge with stored rows

const PRIORITY_ORDER: Record<Priority, number> = { P1: 0, P2: 1, P3: 2 };
const keyOf = (i: Pick<OrgItem, "editionDate" | "source" | "sourceRef">) =>
  `${i.editionDate}|${i.source}|${i.sourceRef}`;

/**
 * Stored rows (assigned or with a changed status) override the derived suggestion; stored rows without a derived
 * counterpart (Isu kritis via Tugaskan) are added. Most urgent first, then derivation order.
 */
export function mergeItems(derived: OrgItem[], stored: OrgItem[]): OrgItem[] {
  const byKey = new Map(stored.map((s) => [keyOf(s), s]));
  const merged = derived.map((d) => {
    const s = byKey.get(keyOf(d));
    if (!s) return d;
    byKey.delete(keyOf(d));
    return {
      ...d,
      id: s.id,
      pic: s.pic,
      support: s.support,
      status: s.status,
      auto: s.auto,
    };
  });
  return [...merged, ...byKey.values()]
    .map((item, i) => ({ item, i }))
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.item.priority] - PRIORITY_ORDER[b.item.priority] ||
        a.i - b.i,
    )
    .map((x) => x.item);
}

export const isStatus = (v: unknown): v is OrgStatus =>
  STATUSES.includes(v as OrgStatus);
export const isSource = (v: unknown): v is OrgSource =>
  SOURCES.includes(v as OrgSource);
