/**
 * "Report Topik Custom": rule-based reading of a free-text request ("analisis aktor kontra demo 19 okt") into a
 * report type, an issue the system tracks, an edition date and the leftover words. Pure, unit-tested.
 * No language model: what the rules cannot place is left as keywords and searched in the stored articles.
 */

export type TopicType = "analisis" | "flash" | "aktor" | "sentimen" | "rekomendasi" | "brief";

export const TOPIC_TYPE_LABEL: Record<TopicType, string> = {
  analisis: "Analisis isu",
  flash: "Flash report",
  aktor: "Analisis aktor",
  sentimen: "Analisis sentimen",
  rekomendasi: "Analisis & rekomendasi",
  brief: "Brief isu",
};

export interface TopicIssue {
  key: string;
  name: string;
  shortName: string | null;
}

export interface ParsedTopic {
  raw: string;
  type: TopicType;
  issueKey: string | null;
  /** YYYY-MM-DD the request names, before it is matched to an edition; null = not named. */
  date: string | null;
  /** Words left after type, date, issue and filler words are removed (keyword search input). */
  terms: string[];
}

export const TOPIC_MIN = 3;
export const TOPIC_MAX = 200;

const MONTH: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

/** Extra words that point at an issue the press names differently (keys as in issues.json). */
const ALIASES: Record<string, string[]> = {
  karhutla: ["asap", "kabut", "kebakaran", "hutan", "hotspot"],
  "ihsg-msci-danantara": ["saham", "bursa", "msci", "ihsg", "danantara"],
  mbg: ["gizi", "makan"],
  "demo-20-oktober": ["demo", "unjuk", "aksi", "mahasiswa"],
  "2-tahun-pemerintahan": ["tahun", "capaian"],
  "kopdes-gaji-asn": ["kopdes", "koperasi", "asn", "gaji"],
};

const FILLER = new Set(
  (
    "buat buatkan bikin tolong susun minta laporan report brief harian daily analisis analisa isu topik soal tentang " +
    "mengenai untuk dan yang di ke dari pada dengan aktor actor tokoh siapa kontra pro sentimen nada persepsi flash kilat " +
    "rekomendasi arahan langkah tanggal hari ini kemarin oktober okt please dong ya fokus medsos online daring berita " +
    "media sosial negatif positif"
  ).split(" "),
);

const words = (s: string) => s.toLocaleLowerCase("id").normalize("NFKD").replace(/[^\p{L}\p{N}\s/&-]/gu, " ").split(/[\s/&-]+/).filter(Boolean);

function typeOf(q: string): TopicType {
  if (/\bflash\b|\bkilat\b/.test(q)) return "flash";
  if (/\baktor\b|\bactor\b|\bsiapa\b|\btokoh\b|\bpejabat\b/.test(q)) return "aktor";
  if (/sentimen|\bnada\b|persepsi/.test(q)) return "sentimen";
  if (/rekomendasi|arahan|\blangkah\b/.test(q)) return "rekomendasi";
  if (/\bbrief\b|\bharian\b|\bdaily\b/.test(q)) return "brief";
  return "analisis";
}

/** Date named in the request, relative words resolved against `today` (YYYY-MM-DD). */
function dateOf(q: string, today: string): { date: string | null; used: string[] } {
  const iso = q.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) return { date: iso[0], used: [iso[0]] };
  const dm = q.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|mei|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\b/);
  if (dm) {
    const day = Number(dm[1]);
    const month = MONTH[dm[2]];
    if (day >= 1 && day <= 31) return { date: `${today.slice(0, 4)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, used: [dm[1], dm[0].split(/\s+/).pop()!] };
  }
  if (/\bkemarin\b/.test(q)) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return { date: d.toISOString().slice(0, 10), used: [] };
  }
  if (/\bhari ini\b/.test(q)) return { date: today, used: [] };
  return { date: null, used: [] };
}

function issueOf(tokens: string[], issues: readonly TopicIssue[]): { key: string | null; used: Set<string> } {
  let best: { key: string; score: number; used: Set<string> } | null = null;
  for (const i of issues) {
    const vocab = new Set([...words(i.name), ...words(i.shortName ?? ""), ...words(i.key), ...(ALIASES[i.key] ?? [])].filter((w) => w.length >= 3 && !FILLER.has(w)));
    const used = new Set(tokens.filter((t) => vocab.has(t)));
    if (used.size > 0 && (!best || used.size > best.score)) best = { key: i.key, score: used.size, used };
  }
  return best ? { key: best.key, used: best.used } : { key: null, used: new Set() };
}

export function parseTopicRequest(raw: string, issues: readonly TopicIssue[], today: string): ParsedTopic {
  const text = raw.trim().replace(/\s+/g, " ").slice(0, TOPIC_MAX);
  const q = text.toLocaleLowerCase("id");
  const { date, used: dateWords } = dateOf(q, today);
  const tokens = words(q).filter((t) => !dateWords.includes(t) && !/^\d+$/.test(t) && !(t in MONTH));
  const issue = issueOf(tokens, issues);
  const terms = [...new Set(tokens.filter((t) => t.length >= 3 && !FILLER.has(t) && !issue.used.has(t)))];
  return { raw: text, type: typeOf(q), issueKey: issue.key, date, terms };
}

/**
 * The edition a report uses: the named date when it is an edition, else the newest edition before it, else the
 * oldest one after it. `editions` newest first. `exact` says whether the named date itself was used.
 */
export function pickEdition(date: string | null, editions: readonly string[], fallback: string): { date: string; exact: boolean } {
  if (!date) return { date: fallback, exact: true };
  if (editions.includes(date)) return { date, exact: true };
  const before = editions.find((d) => d < date);
  return { date: before ?? editions[editions.length - 1] ?? fallback, exact: false };
}
