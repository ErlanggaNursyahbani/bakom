/**
 * Profiling Report (format of the old COMINT v4.1/v4.5 "Profiling Report": 19 numbered sections + Tingkat risiko and
 * Arahan terkait), assembled only from our own data: the statement register, pipeline articles that name the actor
 * (Jev labels), curated official_sentiment, issue snapshots and curated Arahan. A section without a source says so
 * ("Celah data"). Pure (no DB, no React): the page and the HTML/PDF download render the same model.
 */
import { ALIGNMENTS, ALIGNMENT_LABEL, scopeLabel, statementClusterLabel, type Alignment } from "@/components/people/model";
import { fmtDate, fmtDateTime, fmtNumber, fmtSigned, toWibDate } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { LEVEL_LABEL, TIER_LABEL, type Level, type Tier } from "@/lib/viral";
import { ACTOR_KIND_LABEL, RISK_LABEL, RISK_SEDANG, RISK_TINGGI, type ActorEntry } from "./actorDb";
import { STANCE_LABEL, type Stance } from "./actors";
import type { SnaNode } from "./sna";

export type Confidence = "Tinggi" | "Sedang" | "Rendah";
export type Cell = string | { text: string; href: string };
export type Block =
  | { t: "p"; label?: string; text: string }
  | { t: "kv"; rows: [string, string][] }
  | { t: "table"; head: string[]; rows: Cell[][] }
  | { t: "list"; items: string[] }
  | { t: "gap"; text: string }
  | { t: "bars"; label: string; items: { label: string; value: number }[] }
  | { t: "ego" };

export interface ReportSection {
  id: string;
  /** Null for the unnumbered blocks (Tingkat risiko, Arahan terkait). */
  no: number | null;
  title: string;
  confidence: Confidence | null;
  blocks: Block[];
}

export interface ProfileStatement {
  date: string | null;
  cluster: string | null;
  subtopic: string | null;
  summary: string;
  alignment: Alignment;
  isTrigger: boolean;
  outlets: string[];
  url: string | null;
}

export interface ProfileArticle {
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date;
  sentiment: string | null;
  jev: boolean;
}

export interface ProfileInput {
  actor: ActorEntry;
  /** Full institution name and type label (own institution or the official's). */
  institution: { abbr: string; name: string; type: string } | null;
  /** Other officials of the same institution in the officials list. */
  colleagues: string[];
  position: string | null;
  group: string | null;
  statements: ProfileStatement[];
  registerDate: string | null;
  articles: ProfileArticle[];
  window: LiveWindow;
  coActors: { name: string; stance: Stance; count: number }[];
  curatedSentiment: { scope: string; netNews: number | null; netComments: number | null; n: number | null }[];
  sentimentDate: string | null;
  watch: { key: string; label: string; vm: number | null; tier: Tier | null; level: Level | null }[];
  snapshotDate: string | null;
  arahan: { action: string; timing: string | null; actors: string[] }[];
  arahanDate: string | null;
  /** The actor's edges in the curated K/L network (topics and institutions named together), when one exists. */
  kl: { date: string; edges: { kind: "topik" | "instansi"; label: string; weight: number }[] } | null;
  generatedAt: Date;
}

export interface NewsSentiment {
  positif: number;
  netral: number;
  negatif: number;
  labelled: number;
  /** (positif − negatif) / labelled × 100, rounded. */
  net: number;
  /** Some labels are the interim (non-Jev) ones. */
  interim: boolean;
}

export interface ProfileReport {
  actor: ActorEntry;
  title: string;
  subtitle: string;
  windowLabel: string;
  sentiment: NewsSentiment | null;
  ego: { centre: SnaNode; neighbours: SnaNode[] };
  sections: ReportSection[];
  gaps: string[];
  generatedAt: Date;
}

/** Only http(s) links leave the app. */
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : null;
  } catch {
    return null;
  }
}

export function newsSentiment(articles: readonly Pick<ProfileArticle, "sentiment" | "jev">[]): NewsSentiment | null {
  const labelled = articles.filter((a) => a.sentiment === "positif" || a.sentiment === "netral" || a.sentiment === "negatif");
  if (labelled.length === 0) return null;
  const count = (s: string) => labelled.filter((a) => a.sentiment === s).length;
  const [positif, netral, negatif] = [count("positif"), count("netral"), count("negatif")];
  return {
    positif,
    netral,
    negatif,
    labelled: labelled.length,
    net: Math.round(((positif - negatif) / labelled.length) * 100),
    interim: labelled.some((a) => !a.jev),
  };
}

/** Articles per WIB day, oldest first (only days that have articles). */
export function mentionsPerDay(articles: readonly Pick<ProfileArticle, "publishedAt">[]): { label: string; value: number }[] {
  const m = new Map<string, number>();
  for (const a of articles) {
    const d = toWibDate(a.publishedAt);
    m.set(d, (m.get(d) ?? 0) + 1);
  }
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([d, value]) => ({ label: fmtDate(d, "d MMM"), value }));
}

export function topOutlets(articles: readonly Pick<ProfileArticle, "outlet">[], n: number): { label: string; value: number }[] {
  const m = new Map<string, number>();
  for (const a of articles) if (a.outlet) m.set(a.outlet, (m.get(a.outlet) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id")).slice(0, n).map(([label, value]) => ({ label, value }));
}

const TRIM = 220;
const clip = (s: string, n = TRIM) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n: number, word: string) => `${fmtNumber(n)} ${word}`;

/** "KONTRA pemerintah" / … with the no-statement case spelled out. */
export function stanceText(a: Pick<ActorEntry, "stance" | "statements">): string {
  return a.statements > 0 ? STANCE_LABEL[a.stance] : "NETRAL (belum ada pernyataan di register)";
}

export function riskText(a: Pick<ActorEntry, "risk">): string {
  return a.risk ? `${RISK_LABEL[a.risk.band]} · skor ${fmtNumber(a.risk.score)}/100` : "Belum dinilai";
}

export function buildProfile(p: ProfileInput): ProfileReport {
  const a = p.actor;
  const sent = newsSentiment(p.articles);
  const windowLabel = fmtWindow(p.window);
  const reg = p.registerDate ? `register pernyataan ${fmtDate(p.registerDate)}` : "register pernyataan";
  const gaps: string[] = [];
  const gap = (text: string): Block => {
    gaps.push(text);
    return { t: "gap", text };
  };
  const topIssue = a.issues[0]?.label ?? null;
  const byAlign = Object.fromEntries(ALIGNMENTS.map((k) => [k, p.statements.filter((s) => s.alignment === k).length])) as Record<Alignment, number>;
  const newsConf: Confidence = p.articles.length >= 10 ? "Sedang" : "Rendah";

  const sections: ReportSection[] = [];
  const add = (no: number | null, id: string, title: string, confidence: Confidence | null, blocks: Block[]) =>
    sections.push({ id, no, title, confidence, blocks });

  const neighbourCount = a.issues.length + p.coActors.length + (p.kl?.edges.length ?? 0);
  // 2 · scope table first, so the summary can reference the gaps found below.
  const scope: Cell[][] = [
    ["Identitas", "Nama, jabatan, instansi", a.kind === "penutur" ? "Sebagian · jabatan seperti tercetak di register" : "Ada · daftar pejabat & instansi"],
    ["Linimasa", "Pernyataan bertanggal + sebutan per hari", p.statements.length + p.articles.length > 0 ? "Ada" : "Celah data"],
    ["Afiliasi", "Instansi; partai/organisasi lain", p.institution ? "Sebagian · hanya instansi" : "Celah data"],
    ["Jaringan", "Isu terkait + aktor yang disebut bersama", neighbourCount > 0 ? `Ada · ${fmtNumber(neighbourCount)} simpul` : "Celah data"],
    ["Narasi & sikap", "Subtema dan keselarasan pernyataan", p.statements.length > 0 ? `Ada · ${plural(p.statements.length, "pernyataan")}` : "Celah data"],
    ["Media", "Berita pipeline yang menyebut aktor", p.articles.length > 0 ? `Ada · ${plural(p.articles.length, "artikel")}` : "Celah data"],
    ["Akun sosial", "Akun resmi dan percakapan medsos", "Celah data"],
  ];

  // 3 · 4
  const bio: Block[] = [
    {
      t: "kv",
      rows: [
        ["Nama", a.name],
        ["Jenis aktor", ACTOR_KIND_LABEL[a.kind]],
        ["Jabatan / peran", p.position ?? a.role],
        ["Instansi", p.institution ? `${p.institution.name} (${p.institution.abbr})` : (a.institution ?? "—")],
        ...(p.group ? ([["Kelompok", p.group]] as [string, string][]) : []),
      ],
    },
    gap("Riwayat hidup, pendidikan dan rekam karier belum punya sumber di sistem."),
  ];
  const dated = p.statements.filter((s) => s.date).sort((x, y) => (y.date ?? "").localeCompare(x.date ?? ""));
  const perDay = mentionsPerDay(p.articles);
  const timeline: Block[] = [];
  if (dated.length > 0) {
    timeline.push({
      t: "table",
      head: ["Tanggal", "Pernyataan", "Media"],
      rows: dated.slice(0, 8).map((s) => [fmtDate(s.date), clip(s.summary, 160), s.outlets.slice(0, 3).join(", ") || "—"]),
    });
  }
  if (perDay.length > 0) timeline.push({ t: "bars", label: `Sebutan berita per hari · ${windowLabel}`, items: perDay });
  if (timeline.length === 0) timeline.push(gap("Tidak ada pernyataan bertanggal maupun sebutan berita di periode ini."));

  // 7 · ego network
  const klTopics = p.kl?.edges.filter((e) => e.kind === "topik") ?? [];
  const klPeers = p.kl?.edges.filter((e) => e.kind === "instansi") ?? [];
  const neighbours: SnaNode[] = [
    ...a.issues.slice(0, 5).map((i): SnaNode => ({ id: `issue:${i.key}`, label: i.label, kind: "issue", size: i.statements + i.articles })),
    ...klTopics.slice(0, 3).map((t): SnaNode => ({ id: `topik:${t.label}`, label: t.label, kind: "topic", size: t.weight })),
    ...p.coActors.slice(0, 5).map((c): SnaNode => ({ id: `co:${c.name}`, label: c.name, kind: "actor", stance: c.stance, size: c.count })),
  ];
  const klDate = p.kl ? fmtDate(p.kl.date) : "";
  const network: Block[] =
    neighbourCount > 0
      ? [
          { t: "ego" },
          {
            t: "table",
            head: ["Simpul", "Relasi", "Bobot"],
            rows: [
              ...a.issues.map((i) => [i.label, "Isu · pernyataan + berita", `${fmtNumber(i.statements)} pernyataan · ${fmtNumber(i.articles)} artikel`]),
              ...p.coActors.map((c) => [c.name, `Disebut bersama · ${STANCE_LABEL[c.stance]}`, plural(c.count, "artikel")]),
              ...klTopics.map((t) => [t.label, `Topik · jaringan K/L kurasi ${klDate}`, `${fmtNumber(t.weight, { digits: 1 })}% sebutan`]),
              ...klPeers.map((t) => [t.label, `Instansi · jaringan K/L kurasi ${klDate}`, plural(t.weight, "artikel bersama")]),
            ],
          },
          { t: "p", label: "Makna", text: "Relasi menunjukkan isu dan aktor yang muncul bersama dalam sumber yang sama, bukan hubungan formal atau kesepakatan." },
        ]
      : [gap("Belum ada isu atau aktor lain yang terhubung dalam periode ini.")];

  // 8 · narratives from subtopics
  const subtopics = new Map<string, number>();
  for (const s of p.statements) {
    const k = s.subtopic ?? statementClusterLabel(s.cluster);
    subtopics.set(k, (subtopics.get(k) ?? 0) + 1);
  }
  const narrative: Block[] =
    p.statements.length > 0
      ? [
          { t: "list", items: [...subtopics].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} · ${plural(n, "pernyataan")}`) },
          { t: "table", head: ["Tanggal", "Inti pernyataan"], rows: dated.slice(0, 3).map((s) => [fmtDate(s.date), clip(s.summary)]) },
          gap("Indikator ideologi tidak dinilai: tidak ada sumber yang bisa dijadikan bukti."),
        ]
      : [gap(`Belum ada pernyataan aktor ini di ${reg}, jadi narasi utama belum bisa disusun.`)];

  // 9 · stance
  const stanceBlocks: Block[] = [
    {
      t: "p",
      label: "Klasifikasi",
      text: `${stanceText(a)}. Aturan: sejalan = PRO, menekan = KONTRA, lainnya = NETRAL; sikap = kelompok pernyataan terbanyak, seri = NETRAL.`,
    },
  ];
  if (p.statements.length > 0) {
    stanceBlocks.push({ t: "kv", rows: ALIGNMENTS.map((k) => [ALIGNMENT_LABEL[k], fmtNumber(byAlign[k])]) });
  }
  if (p.curatedSentiment.length > 0) {
    stanceBlocks.push({
      t: "table",
      head: ["Cakupan", "Net berita", "Net komentar", "n"],
      rows: p.curatedSentiment.map((s) => [scopeLabel(s.scope), fmtSigned(s.netNews, { digits: 0 }), fmtSigned(s.netComments, { digits: 0 }), fmtNumber(s.n)]),
    });
    stanceBlocks.push({ t: "p", label: "Sumber", text: `Sentimen kurasi edisi ${fmtDate(p.sentimentDate)} (laporan klien).` });
  } else {
    stanceBlocks.push(gap("Tidak ada sentimen kurasi untuk aktor ini."));
  }

  // 10 · media
  const media: Block[] = [];
  if (p.articles.length > 0) {
    media.push({
      t: "kv",
      rows: [
        ["Sebutan berita", `${plural(p.articles.length, "artikel")} · ${windowLabel}`],
        [
          "Sentimen berita",
          sent
            ? `net ${fmtSigned(sent.net, { digits: 0 })} · ${fmtNumber(sent.positif)} positif, ${fmtNumber(sent.netral)} netral, ${fmtNumber(sent.negatif)} negatif dari ${plural(sent.labelled, "artikel berlabel")} (${sent.interim ? "sebagian label interim" : "Label Jev"})`
            : "Belum ada artikel berlabel",
        ],
      ],
    });
    media.push({ t: "bars", label: "Media yang paling sering menyebut", items: topOutlets(p.articles, 5) });
    media.push({
      t: "table",
      head: ["Tanggal", "Judul", "Media"],
      rows: [...p.articles]
        .sort((x, y) => y.publishedAt.getTime() - x.publishedAt.getTime())
        .slice(0, 6)
        .map((r) => {
          const href = safeUrl(r.url);
          return [fmtDate(r.publishedAt, "d MMM HH.mm"), href ? { text: clip(r.title, 140), href } : clip(r.title, 140), r.outlet ?? "—"];
        }),
    });
  } else {
    media.push(gap(`Tidak ada berita pipeline yang menyebut aktor ini · ${windowLabel}.`));
  }
  media.push(gap("Akun media sosial aktor belum dipetakan (konektor medsos menyimpan unggahan tanpa identitas akun)."));

  // Tingkat risiko
  const riskBlocks: Block[] = a.risk
    ? [
        {
          t: "kv",
          rows: [
            ["Tingkat risiko", riskText(a)],
            ["Porsi KONTRA", `${fmtNumber(a.risk.kontraShare * 100, { digits: 0 })}% dari ${plural(a.statements, "pernyataan")}`],
            ["Volume sebutan", `${fmtNumber(a.risk.volume * 100, { digits: 0 })}/100 (log, relatif ke aktor tersering)`],
          ],
        },
        {
          t: "p",
          label: "Cara hitung",
          text: `Skor = porsi pernyataan menekan × volume sebutan × 100. Tinggi ≥ ${RISK_TINGGI}, Sedang ≥ ${RISK_SEDANG}, selain itu Rendah.`,
        },
      ]
    : [gap("Risiko belum dinilai: aktor ini belum punya pernyataan di register, jadi porsi KONTRA tidak bisa dihitung.")];

  // 11 · rule readouts
  const readouts: string[] = [];
  if (a.risk?.band === "tinggi") readouts.push(`Pernyataan menekan dengan sorotan berita tinggi${topIssue ? ` pada isu ${topIssue}` : ""}: kandidat pemantauan harian.`);
  if (a.risk?.band === "sedang") readouts.push("Sebagian pernyataan menekan dengan sorotan berita sedang: pantau bila sebutan naik.");
  if (a.risk?.band === "rendah") readouts.push("Pernyataan mayoritas tidak menekan atau sorotannya rendah.");
  if (sent && sent.labelled >= 10 && sent.net <= -20) readouts.push(`Berita yang menyebut aktor ini cenderung negatif (net ${fmtSigned(sent.net, { digits: 0 })}).`);
  if (sent && sent.labelled >= 10 && sent.net >= 20) readouts.push(`Berita yang menyebut aktor ini cenderung positif (net ${fmtSigned(sent.net, { digits: 0 })}).`);
  const hot = p.watch.filter((w) => w.level === "siaga" || w.level === "krisis");
  if (hot.length > 0) readouts.push(`Terkait isu berstatus ${hot.map((w) => `${w.label} (${LEVEL_LABEL[w.level as Level]})`).join(", ")}.`);
  const implications: Block[] =
    readouts.length > 0
      ? [{ t: "list", items: readouts }, { t: "p", text: "Readout ini diturunkan dengan aturan dari angka di atas, bukan penilaian analis." }]
      : [gap("Data belum cukup untuk readout.")];

  // 13 · episodes
  const triggers = p.statements.filter((s) => s.isTrigger);
  const episode = (triggers.length > 0 ? triggers : [...p.statements].sort((x, y) => y.outlets.length - x.outlets.length).slice(0, 1)).slice(0, 3);
  const episodes: Block[] =
    episode.length > 0
      ? [
          {
            t: "table",
            head: ["Tanggal", "Episode", "Diberitakan oleh"],
            rows: episode.map((s) => {
              const href = safeUrl(s.url);
              return [fmtDate(s.date), href ? { text: clip(s.summary, 180), href } : clip(s.summary, 180), s.outlets.join(", ") || "—"];
            }),
          },
          { t: "p", text: triggers.length > 0 ? "Pernyataan bertanda pemicu di register." : "Pernyataan yang dikutip media terbanyak." },
        ]
      : [gap("Belum ada episode yang terekam untuk aktor ini.")];

  // 16 · watchlist
  const watch: Block[] =
    p.watch.length > 0
      ? [
          {
            t: "table",
            head: ["Isu", "Viral Meter", "Tier", "Level"],
            rows: p.watch.map((w) => [w.label, fmtNumber(w.vm, { digits: 1 }), w.tier ? TIER_LABEL[w.tier] : "—", w.level ? LEVEL_LABEL[w.level] : "—"]),
          },
          { t: "p", label: "Sumber", text: `Snapshot isu edisi ${fmtDate(p.snapshotDate)}.` },
        ]
      : [gap("Aktor ini belum terhubung ke isu yang dipantau.")];

  const arahan: Block[] =
    p.arahan.length > 0
      ? [
          { t: "table", head: ["Arahan", "Waktu", "Pelaku"], rows: p.arahan.map((r) => [clip(r.action, 200), r.timing ?? "—", r.actors.join(", ")]) },
          { t: "p", label: "Sumber", text: `Arahan kurasi edisi ${fmtDate(p.arahanDate)} yang menyebut aktor ini atau instansinya.` },
        ]
      : [gap("Tidak ada arahan kurasi yang menyebut aktor ini.")];

  const conclusion = [
    `${a.name} (${a.role}) diklasifikasikan ${stanceText(a)}`,
    `risiko ${riskText(a).toLowerCase()}`,
    `${plural(a.statements, "pernyataan")} di ${reg}`,
    `${plural(a.mentions, "sebutan berita")} (${windowLabel})`,
    topIssue ? `isu terkuat ${topIssue}` : null,
  ]
    .filter(Boolean)
    .join("; ");

  // Assemble in report order (12 Celah data is filled from the gaps collected above, so it is added last and sorted).
  add(2, "agenda", "Agenda & Ruang Lingkup", null, [
    { t: "p", label: "Konteks", text: "Profil disusun otomatis dari data dashboard; setiap bagian menyebut sumbernya dan apa yang belum ada." },
    { t: "table", head: ["Blok", "Yang diperiksa", "Status bukti"], rows: scope },
    { t: "p", label: "Disambiguasi", text: "Hanya aktor di daftar pejabat, instansi dan register pernyataan yang dapat diprofilkan; nama serupa milik orang lain tidak diklaim." },
  ]);
  add(3, "biografi", "Biografi Dasar", a.kind === "penutur" ? "Sedang" : "Tinggi", bio);
  add(4, "linimasa", "Linimasa Kunci", dated.length > 0 ? "Tinggi" : newsConf, timeline);
  add(5, "afiliasi-politik", "Afiliasi Politik", null, [gap("Afiliasi partai atau politik tidak punya sumber di sistem; tidak disimpulkan dari pemberitaan.")]);
  add(
    6,
    "afiliasi-organisasi",
    "Afiliasi Organisasi",
    p.institution ? "Tinggi" : null,
    p.institution
      ? [
          { t: "kv", rows: [["Instansi", `${p.institution.name} (${p.institution.abbr})`], ["Jenis", p.institution.type]] },
          ...(p.colleagues.length > 0 ? [{ t: "p", label: "Pejabat lain di instansi ini", text: p.colleagues.join(", ") } as Block] : []),
        ]
      : [gap("Instansi aktor tidak tercatat.")],
  );
  add(7, "jaringan", "Relasi & Jaringan (SNA)", neighbours.length > 0 ? newsConf : null, network);
  add(8, "narasi", "Narasi Utama & Indikator Ideologi", p.statements.length > 0 ? "Tinggi" : null, narrative);
  add(9, "sikap", "Sikap terhadap Pemerintah", p.statements.length > 0 ? "Tinggi" : "Rendah", stanceBlocks);
  add(10, "media", "Pemantauan Media & Akun Sosial", p.articles.length > 0 ? newsConf : null, media);
  add(null, "risiko", "Tingkat Risiko", a.risk ? (a.statements >= 3 ? "Sedang" : "Rendah") : null, riskBlocks);
  add(11, "implikasi", "Implikasi", readouts.length > 0 ? "Rendah" : null, implications);
  add(13, "episode", "Studi Kasus / Episode", episode.length > 0 ? "Tinggi" : null, episodes);
  add(
    14,
    "metode",
    "Metode & Standar Bukti",
    null,
    [
      {
        t: "list",
        items: [
          "Sebutan berita: artikel pipeline (judul + cuplikan) yang memuat nama lengkap aktor sebagai kata utuh; instansi juga lewat singkatan ≥ 3 huruf.",
          "Sentimen berita: label per artikel (Jev; label interim ditandai). Net = (positif − negatif) / artikel berlabel × 100.",
          "Sikap: register pernyataan kurasi (sejalan = PRO, menekan = KONTRA, lainnya = NETRAL).",
          `Risiko: porsi KONTRA × volume sebutan (log), 0–100; Tinggi ≥ ${RISK_TINGGI}, Sedang ≥ ${RISK_SEDANG}.`,
          "Kepercayaan: Tinggi = dokumen kurasi; Sedang = ≥ 10 artikel pipeline; Rendah = di bawahnya atau readout aturan.",
        ],
      },
    ],
  );
  add(15, "sumber", "Sumber & Kepatuhan", null, [
    {
      t: "list",
      items: [
        p.registerDate ? `Register pernyataan kurasi edisi ${fmtDate(p.registerDate)}` : "Register pernyataan: belum ada",
        `Berita pipeline (RSS/GDELT) · ${windowLabel} · ${plural(p.articles.length, "artikel")}`,
        p.sentimentDate ? `Sentimen kurasi edisi ${fmtDate(p.sentimentDate)}` : "Sentimen kurasi: belum ada",
        p.snapshotDate ? `Snapshot isu edisi ${fmtDate(p.snapshotDate)}` : "Snapshot isu: belum ada",
        p.kl ? `Jaringan K/L kurasi edisi ${fmtDate(p.kl.date)} (Daily Brief)` : "Jaringan K/L kurasi: belum ada",
      ],
    },
    {
      t: "p",
      label: "Kepatuhan",
      text: "Hanya pejabat, instansi dan penutur register yang diprofilkan; warga biasa tidak. Tidak ada kutipan atau angka karangan. Setiap profil dan unduhan tercatat di log audit.",
    },
  ]);
  add(16, "watchlist", "Watchlist", p.watch.length > 0 ? "Tinggi" : null, watch);
  add(null, "arahan", "Arahan terkait", p.arahan.length > 0 ? "Tinggi" : null, arahan);
  add(17, "kesimpulan", "Kesimpulan", null, [{ t: "p", text: `${conclusion}.` }]);
  add(18, "catatan", "Catatan", null, [
    {
      t: "list",
      items: [
        sent?.interim ? "Sebagian label sentimen berita masih label interim, bukan Jev." : "Label sentimen berita: Jev.",
        "Register pernyataan adalah dokumen kurasi per edisi; pernyataan setelah tanggal register belum masuk.",
        "Angka sebutan menghitung artikel, bukan jumlah kemunculan nama.",
      ],
    },
  ]);
  add(19, "penutup", "Penutup", null, [
    { t: "p", text: `Dibuat ${fmtDateTime(p.generatedAt)} dari data COMINT. Dokumen internal Kedeputian I Bakom RI: jangan diedarkan di luar Bakom.` },
  ]);
  add(12, "celah", "Celah Data", null, gaps.length > 0 ? [{ t: "list", items: [...gaps] }] : [{ t: "p", text: "Tidak ada celah yang tercatat." }]);

  const summary: ReportSection = {
    id: "ringkasan",
    no: 1,
    title: "Ringkasan Eksekutif",
    confidence: null,
    blocks: [
      { t: "p", label: "Intinya", text: `${conclusion}.` },
      {
        t: "kv",
        rows: [
          ["Identitas", `${ACTOR_KIND_LABEL[a.kind]} · ${a.role}`],
          ["Narasi", subtopics.size > 0 ? [...subtopics].sort((x, y) => y[1] - x[1])[0][0] : "Belum ada pernyataan"],
          ["Jaringan", topIssue ? `${plural(a.issues.length, "isu")}; terkuat ${topIssue}` : "Belum ada"],
          ["Sikap", stanceText(a)],
          ["Risiko", riskText(a)],
          ["Celah", `${plural(gaps.length, "celah data")} (bagian 12)`],
        ],
      },
    ],
  };
  const ordered = [summary, ...sections].sort((x, y) => order(x) - order(y));

  return {
    actor: a,
    title: `Profiling Report: ${a.name}`,
    subtitle: `${ACTOR_KIND_LABEL[a.kind]} · ${a.role}`,
    windowLabel,
    sentiment: sent,
    ego: { centre: { id: a.key, label: a.name, kind: "actor", stance: a.stance, size: a.mentions }, neighbours },
    sections: ordered,
    gaps,
    generatedAt: p.generatedAt,
  };
}

// Unnumbered blocks sit where the old report printed them: risk after 10, Arahan after 16.
const order = (s: ReportSection) => (s.no ?? (s.id === "risiko" ? 10.5 : 16.5));
