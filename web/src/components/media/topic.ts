/**
 * Media & Social Watch rules (old COMINT v4.5 "Kronologi topik", "Analyze Topic", evidence-wall chips), applied to
 * our real pipeline data. Pure: unit-tested, usable on server and client.
 */
import { DEFAULT_VIRAL_CONFIG, tierOf, type ViralConfig } from "@/lib/viral";
import { MIN_LABELLED } from "./model";

// ---------------------------------------------------------------- chronology window and direction

/** Window chips of the topic chronology (days ending at the selected edition). */
export const CHRONO_WINDOWS = [2, 3, 5, 7, 10] as const;
export const CHRONO_DEFAULT = 7;

/** `?kronologi=` → one of CHRONO_WINDOWS (anything else → 7). */
export function chronoWindow(raw: string | undefined): number {
  const n = Number(raw);
  return (CHRONO_WINDOWS as readonly number[]).includes(n) ? n : CHRONO_DEFAULT;
}

/** Series colours of the top-5 trend chart, in chronology row order (the heat table marks the same rows with a dot). */
export const TREND_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export type Direction = "naik" | "turun" | "stabil";

/** v4.5 rule: the newest day against the day before; above +15 % is "naik", below −15 % is "turun". */
const DIRECTION_BAND = 0.15;

/**
 * Direction of one chronology row. When the newest day is still running its count is partial, so the two newest
 * complete days are compared instead. A gap (null) on either day gives null.
 */
export function direction(cells: readonly (number | null)[], lastIsPartial: boolean): Direction | null {
  const days = lastIsPartial ? cells.slice(0, -1) : cells;
  const a = days.at(-1);
  const b = days.at(-2);
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (a > b * (1 + DIRECTION_BAND)) return "naik";
  if (a < b * (1 - DIRECTION_BAND)) return "turun";
  return "stabil";
}

// ---------------------------------------------------------------- hottest keywords

/** Words that never start or end a keyword (Indonesian function words, headline verbs, quantities). */
export const KEYWORD_STOPWORDS = [
  "yang", "dan", "untuk", "dari", "dengan", "jadi", "hingga", "soal", "dalam", "lewat", "usai", "akan", "ini", "itu",
  "pada", "oleh", "atas", "agar", "bagi", "tak", "tidak", "bisa", "juga", "sebut", "ungkap", "minta", "kata", "tahun",
  "hari", "the", "ada", "jelang", "terkait", "para", "buka", "gelar", "perkuat", "dorong", "tegaskan", "sampai",
  "masih", "bukan", "kini", "baru", "lagi", "apa", "siap", "beri", "resmi", "bakal", "kenapa", "begini",
  "berikut", "sejumlah", "warga", "video", "foto", "update", "terbaru", "kabar", "news", "berita", "akibat", "dibuka",
  "puluhan", "ratusan", "ribuan", "juta", "miliar", "triliun", "persen", "per",
];

/**
 * The `max` most frequent title bigrams, skipping one that shares a word with a phrase already picked
 * ("pemerintahan prabowo" after "prabowo gibran"), so the chips cover different topics.
 */
export function pickKeywords(rows: readonly { phrase: string; articles: number }[], max = 8): string[] {
  const out: string[] = [];
  const used = new Set<string>();
  for (const r of rows) {
    const words = r.phrase.split(" ");
    if (words.some((w) => used.has(w))) continue;
    words.forEach((w) => used.add(w));
    out.push(r.phrase);
    if (out.length === max) break;
  }
  return out;
}

// ---------------------------------------------------------------- analyze topic

export const TOPIC_MIN = 2;
export const TOPIC_MAX = 80;
/** Words shorter than this are not matched on their own (v4.5: "length > 2"). */
const TERM_MIN = 3;

export type TopicQuery = { ok: true; q: string; terms: string[] } | { ok: false; error: string };

/**
 * `?analisis=` → the trimmed query and its search terms. An item matches when every term starts a word in it; a query
 * with no word of 3+ letters is matched as one phrase.
 */
export function parseTopic(raw: string | undefined): TopicQuery | null {
  if (raw === undefined) return null;
  const q = raw.replace(/\s+/g, " ").trim();
  if (q.length < TOPIC_MIN) return { ok: false, error: `Isi isu atau kata kunci dulu (min. ${TOPIC_MIN} huruf).` };
  if (q.length > TOPIC_MAX) return { ok: false, error: `Kata kunci terlalu panjang (maks. ${TOPIC_MAX} huruf).` };
  const words = [...new Set(q.toLowerCase().split(" ").filter((w) => w.length >= TERM_MIN))];
  return { ok: true, q, terms: words.length ? words : [q.toLowerCase()] };
}

/** Postgres (ARE) regex for "a word starts with `term`", case-insensitive via `~*`. */
export function wordStartPattern(term: string): string {
  return `\\m${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
}

export type TopicRisk = "tinggi" | "sedang" | "rendah";

/** Net within ±10 reads as balanced (berimbang), as on the /program priority map. */
const BALANCED_BAND = 10;

export const TOPIC_RISK_LABEL: Record<TopicRisk, string> = { tinggi: "Tinggi", sedang: "Sedang", rendah: "Rendah" };

/** Automatic advice per risk band (v4.5 "Rekomendasi otomatis"). */
export const TOPIC_ADVICE: Record<TopicRisk, string> = {
  tinggi:
    "Siapkan holding statement dalam 6 jam; satu juru bicara; sajikan data terverifikasi dan tindakan nyata; pantau ulang tiap 3 jam.",
  sedang: "Perkuat amplifikasi fakta lewat akun K/L dan KOL; luruskan pernyataan yang belum selaras.",
  rendah: "Pantau; amplifikasi cerita penerima manfaat bila relevan.",
};

/** The rule as shown under the advice. */
export function topicRuleText(cfg: Pick<ViralConfig, "tierRedMin"> = DEFAULT_VIRAL_CONFIG): string {
  return `Aturan: Tinggi bila net sentimen berita ≤ −50 (≥ ${MIN_LABELLED} artikel berlabel Jev) atau isu utamanya (berita terbanyak) ber-VM di atas ${cfg.tierRedMin}; Sedang bila net ≤ −10; selain itu Rendah.`;
}

/**
 * Risk of a topic from documented rules only: news net sentiment (Jev labels, counted from MIN_LABELLED labelled
 * articles) and the VM of its main issue (the issue with the most matching articles). null when neither exists.
 */
export function topicRisk(
  net: number | null,
  labelled: number,
  mainVm: number | null,
  cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin"> = DEFAULT_VIRAL_CONFIG,
): TopicRisk | null {
  const n = labelled >= MIN_LABELLED ? net : null;
  if (n === null && mainVm === null) return null;
  if ((n !== null && n <= -50) || tierOf(mainVm, cfg) === "red") return "tinggi";
  if (n !== null && n <= -BALANCED_BAND) return "sedang";
  return "rendah";
}

/** Net sentiment, −100..100: (positive − negative) / labelled. */
export function netOf(pos: number, neg: number, labelled: number): number | null {
  return labelled ? Math.round(((pos - neg) / labelled) * 100) : null;
}

// ---------------------------------------------------------------- evidence wall filters

/**
 * Outlet names of official government portals: ministries, regional governments, agencies, the President's site,
 * InfoPublik, Polri/TNI/DPR/MPR/KPK channels, or any *.go.id host. Postgres and JavaScript read it the same way.
 */
export const OFFICIAL_PORTAL_PATTERN =
  "^(kementerian|kemenko|pemerintah|pemprov|pemkab|pemkot|badan|sekretariat|setkab|presiden ri|infopublik|website resmi|situs pemerintah|media hub|ppid|humas|bnpb|polri|tni|dpr|mpr|kpk)( |$)|go\\.id";

const PORTAL_RE = new RegExp(OFFICIAL_PORTAL_PATTERN, "i");

export function isOfficialPortal(outlet: string | null): boolean {
  return outlet !== null && PORTAL_RE.test(outlet);
}

export const EVIDENCE_FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "berita", label: "Berita" },
  { value: "portal", label: "Portal resmi" },
  { value: "pro", label: "Nada pro" },
  { value: "kontra", label: "Nada kontra" },
] as const;

export type EvidenceFilter = (typeof EVIDENCE_FILTERS)[number]["value"];

/** `?bukti=` → a filter (anything else → semua). */
export function evidenceFilter(raw: string | undefined): EvidenceFilter {
  return EVIDENCE_FILTERS.some((f) => f.value === raw) ? (raw as EvidenceFilter) : "semua";
}
