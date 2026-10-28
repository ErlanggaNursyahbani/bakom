/**
 * Knowledge Management (/panduan): the app's own rules written out from the live settings. Pure, unit-tested.
 */
import { z } from "zod";
import { fmtNumber } from "@/lib/format";
import { VM_COMPONENTS, type ViralCalibration, type ViralConfig, type VmComponent } from "@/lib/viral";

/** Pipeline constants that are not settings (pipeline/bakom_pipeline/score.py). */
export const PIPELINE_RULES = {
  newsHours: 24,
  postsHours: 24,
  videoHours: 48,
  momentumHours: 6,
  surgeRatio: 3,
  surgeMin: 10,
  minLabelled: 10,
  minIssueArticles: 3,
} as const;

const n = (v: number, digits?: number) => fmtNumber(v, digits === undefined ? {} : { digits });

/** Rendah / Sedang / Tinggi bands as tierOf() applies them. */
export function tierBands(cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin">): { tier: "grey" | "gold" | "red"; range: string }[] {
  return [
    { tier: "grey", range: `0–${n(cfg.tierGoldMin)}` },
    { tier: "gold", range: `di atas ${n(cfg.tierGoldMin)} s.d. ${n(cfg.tierRedMin)}` },
    { tier: "red", range: `di atas ${n(cfg.tierRedMin)}` },
  ];
}

/** The reference's own sentence, identical to score.py formula() (stored in each snapshot and printed in the PDF). */
export function formulaText(cal: Pick<ViralCalibration, "wViral" | "triggerBonus">): string {
  const r = PIPELINE_RULES;
  return (
    `Viral Meter = ${n(cal.wViral * 100, 0)}% indeks viralitas (berita ${r.newsHours} jam, unggahan ${r.postsHours} jam, ` +
    `interaksi video ${r.videoHours} jam; skala log) + ${n((1 - cal.wViral) * 100, 0)}% momentum (unggahan ` +
    `${r.momentumHours} jam terakhir vs periode sama kemarin) + ${n(cal.triggerBonus, 0)} poin bila ada pemicu terjadwal`
  );
}

export function viralIndexText(): string {
  return (
    `Indeks viral = rata-rata skala log (terhadap isu teratas) berita ${PIPELINE_RULES.newsHours} jam, ` +
    `unggahan ${PIPELINE_RULES.postsHours} jam, dan interaksi video ${PIPELINE_RULES.videoHours} jam`
  );
}

export function momentumText(): string {
  const h = PIPELINE_RULES.momentumHours;
  return `Momentum = 50 + 25 × log₂(unggahan ${h} jam terakhir ÷ ${h} jam yang sama kemarin)`;
}

const counts = z.object({ articles: z.number(), posts: z.number(), video: z.number() });
const exampleSchema = z.object({
  articles: z.number(),
  outlets: z.number(),
  posts: z.number(),
  video_interactions: z.number(),
  video_posts: z.number(),
  scores: z.object({ articles: z.number().nullable(), posts: z.number().nullable(), video: z.number().nullable() }),
  board_max: counts,
  viral_index: z.number(),
  momentum: z.number(),
  momentum_basis: z.enum(["posts", "articles", "none"]),
  momentum_6h: z.number(),
  momentum_6h_prev: z.number(),
  trigger_bonus: z.number(),
  trigger_label: z.string().nullable().optional(),
  calibration_version: z.number().nullable(),
});

export interface VmExample {
  /** Raw counts: articles 24 h, posts 24 h, video interactions 48 h. */
  values: Record<VmComponent, number>;
  /** 0–100 log score per component; null when no issue on the board had that component. */
  scores: Record<VmComponent, number | null>;
  boardMax: Record<VmComponent, number>;
  outlets: number;
  videoPosts: number;
  viralIndex: number;
  momentum: number;
  /** posts / articles in the 6 h windows, or "none" = too little volume, momentum fixed at 50. */
  momentumBasis: "posts" | "articles" | "none";
  momentumNow: number;
  momentumPrev: number;
  triggerBonus: number;
  triggerLabel: string | null;
  calibrationVersion: number | null;
}

/** The components a pipeline snapshot stores in its provenance; null when the shape is not there (curated, or a
 * snapshot scored with the old fitted method). */
export function parseVmExample(provenance: unknown): VmExample | null {
  const p = exampleSchema.safeParse(provenance);
  if (!p.success) return null;
  const d = p.data;
  return {
    values: { articles: d.articles, posts: d.posts, video: d.video_interactions },
    scores: Object.fromEntries(VM_COMPONENTS.map((k) => [k, d.scores[k]])) as Record<VmComponent, number | null>,
    boardMax: d.board_max,
    outlets: d.outlets,
    videoPosts: d.video_posts,
    viralIndex: d.viral_index,
    momentum: d.momentum,
    momentumBasis: d.momentum_basis,
    momentumNow: d.momentum_6h,
    momentumPrev: d.momentum_6h_prev,
    triggerBonus: d.trigger_bonus,
    triggerLabel: d.trigger_label ?? null,
    calibrationVersion: d.calibration_version,
  };
}

// ---------------------------------------------------------------- L0–L4 (old COMINT "Cara membaca level eskalasi")

export interface EscalationLevel {
  code: "L0" | "L1" | "L2" | "L3" | "L4";
  name: string;
  /** Stored level for L1–L3; L0 and L4 are not levels in the data. */
  level: "waspada" | "siaga" | "krisis" | null;
  definition: string;
  trigger: string;
  actions: string[];
  owner: string;
  rhythm: string;
}

/**
 * L0–L4 with the old site's columns (definisi, pemicu, usulan aksi, penanggung jawab, ritme), written to match the rules
 * COMINT applies: L1/L2 by levelOf() with the live thresholds, L3 only by an analyst, L0 and L4 outside the stored levels.
 * Owners are the Deputi I units (Organisasi Deputi I module).
 */
export function escalationLevels(cfg: ViralConfig): EscalationLevel[] {
  const siaga =
    `VM di atas ${n(cfg.siagaVmHigh)} dengan kontra minimal ${n(cfg.siagaKontraHigh)}%, ` +
    `atau VM minimal ${n(cfg.siagaVmMid)} dengan kontra minimal ${n(cfg.siagaKontraMid)}%`;
  return [
    {
      code: "L0",
      name: "Pantau",
      level: null,
      definition: `Isu punya Viral Meter tetapi belum diberi level: % kontra belum bisa dihitung karena berita berlabel sikap kurang dari ${n(PIPELINE_RULES.minLabelled)}.`,
      trigger: "Snapshot isu tanpa level",
      actions: ["Pantau di edisi harian", "Kumpulkan berita berlabel sampai % kontra terukur", "Perbarui pustaka fakta K/L terkait"],
      owner: "Insights, Research & Intelligence Lead (analis piket)",
      rhythm: "Brief harian, edisi beku 07.00 WIB",
    },
    {
      code: "L1",
      name: "Waspada",
      level: "waspada",
      definition: "Viral Meter dan % kontra sudah terukur, tetapi belum memenuhi aturan Siaga.",
      trigger: `VM dan % kontra terukur, di bawah ambang Siaga (${siaga})`,
      actions: ["Siapkan holding statement dan tanya-jawab", "Koordinasi dengan humas K/L penanggung jawab isu", "Pantau sebutan pejabat dan media tiap 6 jam"],
      owner: "Insights, Research & Intelligence Lead + Integration & Coordination Manager",
      rhythm: "Pembaruan tiap 6 jam",
    },
    {
      code: "L2",
      name: "Siaga",
      level: "siaga",
      definition: "Isu ramai dengan nada kontra tinggi; mulai menekan pejabat atau kebijakan dan berpotensi turun ke lapangan.",
      trigger: siaga,
      actions: [
        "Satu juru bicara dan satu narasi: rapat narasi kurang dari 6 jam",
        "Rilis fakta dan tindakan nyata; luruskan pernyataan pejabat yang tidak selaras",
        "Brief pimpinan untuk 24–72 jam ke depan",
      ],
      owner: "Deputi I · Head of Strategy + Narrative & Messaging Architect, bersama Kemenko terkait",
      rhythm: "Pembaruan tiap 3 jam dan brief khusus",
    },
    {
      code: "L3",
      name: "Krisis",
      level: "krisis",
      definition: "Situasi sulit dikendalikan. Tidak pernah dihitung otomatis: ditetapkan analis untuk edisi tertentu.",
      trigger: "Penilaian analis, mis. aksi massa atau korban, liputan internasional, atau pernyataan pejabat saling bertentangan",
      actions: [
        "Aktifkan tim krisis komunikasi 24 jam",
        "Pernyataan Presiden atau Mensesneg bila perlu; konferensi pers terpadu",
        "Pernyataan pejabat hanya lewat juru bicara; klarifikasi hoaks secara langsung",
      ],
      owner: "Kepala Bakom, Mensesneg dan Menko terkait; Deputi I memimpin ruang krisis",
      rhythm: "Pembaruan tiap jam",
    },
    {
      code: "L4",
      name: "Darurat nasional",
      level: null,
      definition: "Krisis lintas sektor yang mengancam stabilitas nasional. Di luar COMINT: tidak ada isu yang diberi level ini di data.",
      trigger: "Ditetapkan Presiden atau rapat terbatas",
      actions: ["Komando komunikasi terpusat di bawah Presiden", "Siaran nasional dan koordinasi lintas K/L, pemda, TNI-Polri", "Laporan situasi berkala ke Presiden"],
      owner: "Presiden; Kepala Bakom sebagai koordinator komunikasi",
      rhythm: "Real-time",
    },
  ];
}

/** "Contoh membaca" from a real snapshot: which Siaga rule it meets, with the live thresholds. */
export function levelExample(
  s: { name: string; date: string; vm: number; kontraPct: number },
  cfg: ViralConfig,
): { meets: boolean; rule: string } {
  if (s.vm > cfg.siagaVmHigh && s.kontraPct >= cfg.siagaKontraHigh) {
    return { meets: true, rule: `VM di atas ${n(cfg.siagaVmHigh)} dengan kontra minimal ${n(cfg.siagaKontraHigh)}%` };
  }
  if (s.vm >= cfg.siagaVmMid && s.kontraPct >= cfg.siagaKontraMid) {
    return { meets: true, rule: `VM minimal ${n(cfg.siagaVmMid)} dengan kontra minimal ${n(cfg.siagaKontraMid)}%` };
  }
  return { meets: false, rule: "di bawah kedua ambang Siaga" };
}

// ---------------------------------------------------------------- one sentence per edition

export interface EditionLine {
  date: string;
  curated: boolean;
  coverSentence: string | null;
  headline: string | null;
  topName: string | null;
  topVm: number | null;
  tinggi: number;
  issues: number;
}

/** One sentence for an edition: the curated brief's own cover sentence, else one built from its snapshots. */
export function editionSentence(e: EditionLine): string {
  const own = e.coverSentence?.trim() || e.headline?.trim();
  if (own) return own;
  if (!e.topName || e.topVm === null) return "Belum ada isu terukur di edisi ini.";
  const rest = e.tinggi > 1 ? `; ${n(e.tinggi)} dari ${n(e.issues)} isu di tier Tinggi` : e.tinggi === 1 ? "; satu-satunya isu di tier Tinggi" : "";
  return `${e.topName} memuncaki Viral Meter (${n(e.topVm, 1)})${rest}.`;
}

// ---------------------------------------------------------------- reference library

const SOURCE_DOCS: Record<string, { title: string; description: string }> = {
  "Daily_Brief.pdf": {
    title: "Daily Brief Bakom",
    description: "Ringkasan eksekutif, Viral Meter isu, temuan kunci, arahan P1 dan usulan agenda.",
  },
  "Media_Summary.pdf": {
    title: "Media Summary",
    description: "Klaster pemberitaan, sentimen media, sorotan pejabat dan media terbanyak.",
  },
  "Media_Summary_MBG.pdf": {
    title: "Media Summary MBG/BGN",
    description: "Narasi Makan Bergizi Gratis: klaster, sentimen berita dan komentar, kasus per provinsi.",
  },
  "Peta_Pernyataan.pdf": {
    title: "Peta Pernyataan Pejabat Karhutla",
    description: "Register pernyataan pejabat dengan keselarasan, sentimen komentar dan Viral Meter K/L.",
  },
  "analysis-pack-19okt.json": {
    title: "Paket analisis Daily Brief 19 Okt",
    description: "BLUF, Viral Meter isu dan K/L, sentimen komentar ke pejabat, arahan 24–72 jam dan jaringan K/L.",
  },
};

export function sourceDoc(file: string): { title: string; description: string | null } {
  return SOURCE_DOCS[file] ?? { title: file, description: null };
}

/** Working documents kept in the repository (docs/ops). Titles and purpose only. */
export const OPS_DOCS: readonly { file: string; title: string; description: string }[] = [
  { file: "runbook-harian.md", title: "Runbook operasi harian", description: "Jadwal dan langkah piket harian pipeline dan aplikasi." },
  { file: "klasifikasi-data.md", title: "Klasifikasi data", description: "Usulan tingkat klasifikasi tiap jenis data COMINT; menunggu pengesahan Walidata." },
  { file: "respons-insiden.md", title: "Prosedur respons insiden", description: "Langkah dan peran saat terjadi insiden keamanan atau data." },
  { file: "checklist-keamanan.md", title: "Checklist keamanan go-live", description: "Pemeriksaan keamanan sebelum go-live mengacu Peraturan BSSN." },
  { file: "dpia-draft.md", title: "Draf DPIA", description: "Penilaian dampak pelindungan data pribadi; draf kerja untuk Bakom." },
  { file: "keputusan-terbuka.md", title: "Keputusan terbuka", description: "Keputusan yang hanya bisa diambil Bakom, dengan rekomendasi dan dampaknya." },
];
