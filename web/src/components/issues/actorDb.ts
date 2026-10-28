/**
 * "Database aktor" for Issue & Actor Discovery (/isu). Pure (no DB, no React), unit-tested in actorDb.test.ts.
 *
 * Actors are public figures only: officials (`officials`), institutions (`institutions`, except the Presidency rows,
 * which the President/VP officials already cover) and register speakers without an official slug. Never private
 * citizens: a name that is not one of these is not profiled.
 *
 * - Pengaruh = pipeline articles (title + snippet) in the actor window that name the actor.
 * - Klasifikasi = statement register: sejalan = PRO, menekan = KONTRA, everything else (incl. no statement) = NETRAL.
 * - Risiko = KONTRA share of the actor's statements × mention volume (log-scaled to the most-mentioned actor), 0–100.
 *   No statements → not assessed. Bands: Tinggi ≥ 50, Sedang ≥ 20, else Rendah.
 * - Relasi = issues linked to the actor: its statements (register cluster → issue) + articles that name it and are
 *   tagged with an issue (co-mention).
 */
import { mentionMatcher, nameVariants } from "@/lib/live";
import type { Alignment } from "@/components/people/model";
import { institutionTypeLabel } from "@/components/people/model";
import { STANCE_OF, stanceOf, type Stance, type StanceCounts } from "./actors";

export type ActorKind = "pejabat" | "instansi" | "penutur";

export const ACTOR_KIND_LABEL: Record<ActorKind, string> = {
  pejabat: "Pejabat",
  instansi: "Instansi",
  penutur: "Penutur register",
};

/** Clusters of the 20 Okt Peta Pernyataan, which is the Karhutla register (seed README). Unknown clusters link no issue. */
export const REGISTER_CLUSTER_ISSUE: Record<string, string> = {
  "status-karhutla": "karhutla",
  "kebutuhan-dasar": "karhutla",
  "penegakan-hukum": "karhutla",
  "respons-internasional": "karhutla",
};

export const RISK_TINGGI = 50;
export const RISK_SEDANG = 20;

export type RiskBand = "tinggi" | "sedang" | "rendah";
export const RISK_LABEL: Record<RiskBand, string> = { tinggi: "Tinggi", sedang: "Sedang", rendah: "Rendah" };

export interface Risk {
  score: number;
  band: RiskBand;
  /** Share of the actor's statements that are menekan (0–1). */
  kontraShare: number;
  /** ln(1 + mentions) / ln(1 + max mentions of any actor), 0–1. */
  volume: number;
}

export interface OfficialInput {
  slug: string;
  name: string;
  position: string | null;
  institutionAbbr: string | null;
  group: string | null;
}

export interface InstitutionInput {
  abbr: string;
  name: string;
  type: string | null;
}

export interface StatementInput {
  officialSlug: string | null;
  speakerName: string | null;
  speakerPosition: string | null;
  institutionAbbr: string | null;
  cluster: string | null;
  alignment: Alignment;
}

export interface ArticleText {
  /** Title + snippet. */
  text: string;
  issueKey: string | null;
}

export interface IssueLink {
  key: string;
  label: string;
  statements: number;
  articles: number;
}

export interface ActorEntry {
  /** "o:<slug>" | "i:<abbr>" | "n:<lowercased speaker name>" */
  key: string;
  /** Display name (an institution's abbreviation). */
  name: string;
  kind: ActorKind;
  /** "Menteri Kehutanan · Kemenhut", "Kementerian · Kementerian Kehutanan", "Penutur register · BMKG". */
  role: string;
  slug: string | null;
  institution: string | null;
  stance: Stance;
  counts: StanceCounts;
  statements: number;
  mentions: number;
  /** Linked issues, heaviest first (statements + articles). */
  issues: IssueLink[];
  risk: Risk | null;
}

// ---------------------------------------------------------------- mention matching

interface Doc {
  raw: string;
  /** Lowercased words: a cheap prefilter before the whole-word regex (12k articles × ~140 actors per page). */
  words: Set<string>;
}

const WORD_SPLIT = /[^\p{L}\p{N}]+/u;
const wordsOf = (s: string) => s.toLowerCase().split(WORD_SPLIT).filter(Boolean);

export function toDocs(articles: readonly ArticleText[]): Doc[] {
  return articles.map((a) => {
    const raw = a.text.replace(/[’‘`]/g, "'").replace(/\s+/g, " ");
    return { raw, words: new Set(wordsOf(raw)) };
  });
}

/** Case-insensitive whole-word name match (officials, institution full names). */
function nameTest(name: string): (d: Doc) => boolean {
  const variants = nameVariants(name).map(wordsOf);
  const re = mentionMatcher(name);
  return (d) => variants.some((ws) => ws.every((w) => d.words.has(w))) && re.test(d.raw);
}

/** Case-sensitive whole-word abbreviation match ("BNPB", "Kemenhut", "ATR/BPN"). */
function abbrTest(abbr: string): (d: Doc) => boolean {
  // abbr comes from the curated actor list and is regex-escaped here.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${abbr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");
  const ws = wordsOf(abbr);
  return (d) => ws.every((w) => d.words.has(w)) && re.test(d.raw);
}

/** Institutions are named by full name, or by abbreviation when it is ≥ 3 letters and not a country (too generic). */
export function institutionTest(i: InstitutionInput): (d: Doc) => boolean {
  const byName = nameTest(i.name);
  const useAbbr = i.abbr.length >= 3 && i.abbr !== i.name && i.type !== "negara_lain";
  const byAbbr = useAbbr ? abbrTest(i.abbr) : null;
  return (d) => byName(d) || (byAbbr !== null && byAbbr(d));
}

export const officialTest = (o: Pick<OfficialInput, "name">) => nameTest(o.name);

/** Indices of the docs each actor is named in. */
export function scanMentions(tests: ReadonlyMap<string, (d: Doc) => boolean>, docs: readonly Doc[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const [key, test] of tests) {
    const hits: number[] = [];
    docs.forEach((d, i) => {
      if (test(d)) hits.push(i);
    });
    if (hits.length > 0) out.set(key, hits);
  }
  return out;
}

// ---------------------------------------------------------------- derivations

export function riskOf(counts: StanceCounts, mentions: number, maxMentions: number): Risk | null {
  const total = counts.kontra + counts.netral + counts.pro;
  if (total === 0) return null;
  const kontraShare = counts.kontra / total;
  const volume = maxMentions > 0 ? Math.log1p(mentions) / Math.log1p(maxMentions) : 0;
  const score = Math.round(100 * kontraShare * volume);
  const band: RiskBand = score >= RISK_TINGGI ? "tinggi" : score >= RISK_SEDANG ? "sedang" : "rendah";
  return { score, band, kontraShare, volume };
}

/** Who a register row belongs to: its official, else its institution (when known), else the printed speaker. */
export function statementActorKey(s: StatementInput, institutions: ReadonlySet<string>): string | null {
  if (s.officialSlug) return `o:${s.officialSlug}`;
  if (s.institutionAbbr && institutions.has(s.institutionAbbr)) return `i:${s.institutionAbbr}`;
  const name = s.speakerName?.trim();
  return name ? `n:${name.toLowerCase()}` : null;
}

export function institutionActorKey(abbr: string): string {
  return `i:${abbr}`;
}

/** An edge of a curated K/L network (kl_topic_edges, e.g. Daily Brief 19 Okt), resolved to actor keys. */
export interface KlEdge {
  /** Actor key of the institution. */
  source: string;
  kind: "topik" | "instansi";
  /** Topic label as printed, or the other institution's actor key. */
  target: string;
  /** topik: % of the institution's coverage on the topic; instansi: articles naming both. */
  weight: number;
}

/** Actor key for an institution abbreviation; the Presidency rows map to their official (Presiden → the President). */
export function abbrActorKey(
  abbr: string,
  institutions: readonly InstitutionInput[],
  officials: readonly Pick<OfficialInput, "slug" | "institutionAbbr">[],
): string {
  const inst = institutions.find((i) => i.abbr === abbr);
  const official = inst?.type === "presiden" ? officials.find((o) => o.institutionAbbr === abbr) : undefined;
  return official ? `o:${official.slug}` : institutionActorKey(abbr);
}

/** Institutions that become actors (the Presidency rows duplicate the President/VP officials). */
export function actorInstitutions<T extends InstitutionInput>(all: readonly T[]): T[] {
  return all.filter((i) => i.type !== "presiden");
}

export interface BuildInput {
  officials: readonly OfficialInput[];
  institutions: readonly InstitutionInput[];
  statements: readonly StatementInput[];
  articles: readonly ArticleText[];
  /** Doc indices per actor key (from scanMentions over the same articles). */
  hits: ReadonlyMap<string, readonly number[]>;
  issueLabel: ReadonlyMap<string, string>;
}

/** Every actor with at least one statement or mention, most mentioned first. */
export function buildActors({ officials, institutions, statements, articles, hits, issueLabel }: BuildInput): ActorEntry[] {
  const inst = new Map(actorInstitutions(institutions).map((i) => [i.abbr, i]));
  const byKey = new Map<string, StatementInput[]>();
  const known = new Set(inst.keys());
  for (const s of statements) {
    const k = statementActorKey(s, known);
    if (k) byKey.set(k, [...(byKey.get(k) ?? []), s]);
  }
  const keys = new Set([...byKey.keys(), ...hits.keys()]);
  const maxMentions = Math.max(0, ...[...hits.values()].map((h) => h.length));
  const official = new Map(officials.map((o) => [o.slug, o]));

  const actors: ActorEntry[] = [];
  for (const key of keys) {
    const own = byKey.get(key) ?? [];
    const docs = hits.get(key) ?? [];
    const base = describe(key, own, official, inst);
    if (!base) continue;
    const counts: StanceCounts = { kontra: 0, netral: 0, pro: 0 };
    for (const s of own) counts[STANCE_OF[s.alignment]] += 1;
    actors.push({
      ...base,
      key,
      stance: stanceOf(counts),
      counts,
      statements: own.length,
      mentions: docs.length,
      issues: linkIssues(own, docs, articles, issueLabel),
      risk: riskOf(counts, docs.length, maxMentions),
    });
  }
  return actors.sort((a, b) => b.mentions - a.mentions || b.statements - a.statements || a.name.localeCompare(b.name, "id"));
}

function describe(
  key: string,
  own: readonly StatementInput[],
  official: ReadonlyMap<string, OfficialInput>,
  inst: ReadonlyMap<string, InstitutionInput>,
): Pick<ActorEntry, "name" | "kind" | "role" | "slug" | "institution"> | null {
  const [type, id] = [key.slice(0, 1), key.slice(2)];
  if (type === "o") {
    const o = official.get(id);
    if (!o) return null;
    return {
      name: o.name,
      kind: "pejabat",
      role: [o.position, o.institutionAbbr].filter(Boolean).join(" · ") || "Jabatan tidak tercatat",
      slug: o.slug,
      institution: o.institutionAbbr,
    };
  }
  if (type === "i") {
    const i = inst.get(id);
    if (!i) return null;
    return { name: i.abbr, kind: "instansi", role: `${institutionTypeLabel(i.type)} · ${i.name}`, slug: null, institution: i.abbr };
  }
  const s = own[0];
  if (!s?.speakerName) return null;
  return {
    name: s.speakerName.trim(),
    kind: "penutur",
    role: [s.speakerPosition, s.institutionAbbr].filter(Boolean).join(" · ") || "Penutur register",
    slug: null,
    institution: s.institutionAbbr,
  };
}

function linkIssues(
  own: readonly StatementInput[],
  docs: readonly number[],
  articles: readonly ArticleText[],
  issueLabel: ReadonlyMap<string, string>,
): IssueLink[] {
  const m = new Map<string, { statements: number; articles: number }>();
  const bump = (k: string | null | undefined, field: "statements" | "articles") => {
    if (!k || !issueLabel.has(k)) return;
    const cur = m.get(k) ?? { statements: 0, articles: 0 };
    m.set(k, { ...cur, [field]: cur[field] + 1 });
  };
  for (const s of own) bump(s.cluster ? REGISTER_CLUSTER_ISSUE[s.cluster] : null, "statements");
  for (const i of docs) bump(articles[i]?.issueKey, "articles");
  return [...m]
    .map(([key, c]) => ({ key, label: issueLabel.get(key) ?? key, ...c }))
    .sort((a, b) => b.statements + b.articles - (a.statements + a.articles) || a.label.localeCompare(b.label, "id"));
}

// ---------------------------------------------------------------- filters & lookup

export interface ActorDbFilters {
  issue: string | null;
  stance: Stance | null;
}

export function filterActorDb(actors: readonly ActorEntry[], f: ActorDbFilters): ActorEntry[] {
  return actors.filter((a) => (f.stance === null || a.stance === f.stance) && (f.issue === null || a.issues.some((i) => i.key === f.issue)));
}

/** Issues that at least one actor links to, with how many actors, most actors first. */
export function issueOptions(actors: readonly ActorEntry[]): { key: string; label: string; n: number }[] {
  const m = new Map<string, { label: string; n: number }>();
  for (const a of actors) for (const i of a.issues) m.set(i.key, { label: i.label, n: (m.get(i.key)?.n ?? 0) + 1 });
  return [...m].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "id"));
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[@*"“”'’]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export const PROFILE_QUERY_MIN = 2;
export const PROFILE_QUERY_MAX = 80;

/** Trimmed ?q= when it is a usable profiling query, else null. */
export function parseProfileQuery(v: string | undefined): string | null {
  const q = v?.replace(/\s+/g, " ").trim() ?? "";
  return q.length >= PROFILE_QUERY_MIN && q.length <= PROFILE_QUERY_MAX ? q : null;
}

export type ActorMatch =
  | { kind: "found"; actor: ActorEntry }
  | { kind: "ambiguous"; candidates: ActorEntry[] }
  | { kind: "none"; suggestions: ActorEntry[] };

const SUGGESTIONS = 5;

/**
 * Resolve a typed name to one actor: exact name/abbreviation/slug/key first, then a unique partial match
 * (several → the user picks). Nothing → nearest names by shared bigrams, as suggestions only.
 */
export function matchActor(actors: readonly ActorEntry[], query: string): ActorMatch {
  const q = fold(query);
  const exact = actors.filter((a) => fold(a.name) === q || a.slug === q || fold(a.key) === q);
  if (exact.length === 1) return { kind: "found", actor: exact[0] };
  if (exact.length > 1) return { kind: "ambiguous", candidates: exact };
  const partial = q.length >= 3 ? actors.filter((a) => fold(a.name).includes(q) || fold(a.role).includes(q)) : [];
  if (partial.length === 1) return { kind: "found", actor: partial[0] };
  if (partial.length > 1) return { kind: "ambiguous", candidates: partial.slice(0, 8) };
  const scored = actors
    .map((a) => ({ a, s: dice(q, fold(a.name)) }))
    .filter((x) => x.s >= 0.3)
    .sort((x, y) => y.s - x.s);
  return { kind: "none", suggestions: scored.slice(0, SUGGESTIONS).map((x) => x.a) };
}

function bigrams(s: string): string[] {
  return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2));
}

/** Sørensen–Dice similarity over character bigrams (0–1). */
export function dice(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (x.length === 0 || y.length === 0) return 0;
  const pool = [...y];
  let common = 0;
  for (const g of x) {
    const i = pool.indexOf(g);
    if (i >= 0) {
      common++;
      pool.splice(i, 1);
    }
  }
  return (2 * common) / (x.length + y.length);
}
