/**
 * The five units of Deputi I · Bidang Strategi dan Sistem Komunikasi (COMINT v4.5). Names, scope, horizon and
 * deliverables are reference text from the PDF "Divisi Strategis Komunikasi & Public Relations — Pendetailan Role,
 * Scope, dan Contoh Deliverable" (Bakom RI, hal. 6–13, §3.2–3.6). Titles only, never person names.
 * Keys match the `org_units` table (migration 019).
 */
export const UNIT_KEYS = [
  "perencanaan",
  "narasi",
  "insight",
  "integrasi",
  "evaluasi",
] as const;
export type UnitKey = (typeof UNIT_KEYS)[number];

export interface OrgUnit {
  key: UnitKey;
  no: number;
  name: string;
  /** Second title in the PDF, when it has one. */
  alt?: string;
  short: string;
  cluster: "strategi" | "sistem";
  pdf: string;
  focus: string;
  horizon: string;
  /** Horizon on the 0–24 month axis; `ongoing` = continuous work over the whole axis. */
  span: [number, number];
  ongoing?: boolean;
  keyDeliverable: string;
  scope: string[];
  deliverables: string[];
  inti: string;
  /** Categorical colour (DESIGN.md §8: --chart-1..5), identity only, always next to the unit's name. */
  color: string;
}

export const DEPUTI = {
  title: "Deputi I",
  bidang: "Bidang Strategi dan Sistem Komunikasi",
  role: "Head of Strategy",
} as const;

export const CLUSTERS = [
  { key: "strategi", name: "Strategi", note: "Rencana & narasi" },
  {
    key: "sistem",
    name: "Sistem Komunikasi",
    note: "Data, koordinasi & pengukuran",
  },
] as const;

export const UNITS: readonly OrgUnit[] = [
  {
    key: "perencanaan",
    no: 1,
    name: "Strategy & Planning Lead",
    alt: "Strategic Planner",
    short: "Strategy & Planning",
    cluster: "strategi",
    pdf: "3.2",
    focus: "Perencanaan & kalender",
    horizon: "3–12 bulan",
    span: [3, 12],
    keyDeliverable: "Integrated Comms Calendar",
    scope: [
      "Menyusun rencana komunikasi untuk inisiatif kebijakan, program, atau kampanye besar.",
      "Mengelola kalender komunikasi terintegrasi.",
      "Mengidentifikasi gap dan peluang dalam sequencing pesan.",
      "Menjadi integrator antar unit (media, digital, internal, dll.).",
    ],
    deliverables: [
      "Communication Plan per program/kebijakan prioritas",
      "Integrated Communications Calendar (3–12 bulan)",
      "Risk & Opportunity Mapping komunikasi",
      "Scenario planning untuk isu potensial",
    ],
    inti: "Peran ini mengatur urutan pesan: kapan, lewat unit mana, dan dengan risiko apa.",
    color: "var(--chart-1)",
  },
  {
    key: "narasi",
    no: 2,
    name: "Narrative & Messaging Architect",
    short: "Narrative & Messaging",
    cluster: "strategi",
    pdf: "3.3",
    focus: "Narasi & konsistensi pesan",
    horizon: "Berkelanjutan",
    span: [0, 24],
    ongoing: true,
    keyDeliverable: "Narrative Framework & Message House",
    scope: [
      "Mengembangkan dan menjaga “satu narasi” (narrative framework).",
      "Menyusun message house / key messages untuk prioritas nasional atau lembaga.",
      "Memastikan konsistensi pesan lintas kanal dan lintas kementerian.",
      "Menerjemahkan kebijakan teknis menjadi bahasa yang mudah dipahami publik.",
      "Menjaga tone of voice dan standar bahasa.",
    ],
    deliverables: [
      "National / Institutional Narrative Framework",
      "Message House (untuk tema atau kebijakan tertentu)",
      "Core Messages & Supporting Messages",
      "Talking Points level strategis untuk pimpinan",
      "Style Guide / Tone of Voice Guide",
    ],
    inti: "Kebijakan teknis diterjemahkan menjadi bahasa publik yang sama, di kanal dan kementerian mana pun.",
    color: "var(--chart-4)",
  },
  {
    key: "insight",
    no: 3,
    name: "Insights, Research & Intelligence Lead",
    short: "Insights & Intelligence",
    cluster: "sistem",
    pdf: "3.4",
    focus: "Data & pemahaman publik",
    horizon: "Berkelanjutan",
    span: [0, 24],
    ongoing: true,
    keyDeliverable: "Strategic Intelligence Brief",
    scope: [
      "Melakukan riset audiens, social listening, dan media monitoring tingkat strategis.",
      "Menganalisis persepsi publik, isu yang sedang berkembang, dan peluang narasi.",
      "Memberikan input berbasis data untuk perencanaan strategi.",
      "Mengidentifikasi risiko reputasi lebih awal.",
    ],
    deliverables: [
      "Audience Insight Report (per segmen atau isu)",
      "Weekly / Monthly Strategic Intelligence Brief",
      "Perception & Reputation Dashboard",
      "Rekomendasi penyesuaian pesan berdasarkan data",
      "Pre-bunking atau early warning report",
    ],
    inti: "Strategi disusun dari data persepsi publik, dan risiko reputasi terlihat sebelum membesar.",
    color: "var(--chart-3)",
  },
  {
    key: "integrasi",
    no: 4,
    name: "Integration & Coordination Manager",
    short: "Integration & Coordination",
    cluster: "sistem",
    pdf: "3.5",
    focus: "Sinkronisasi lintas unit",
    horizon: "Operasional-strategis",
    span: [0, 6],
    keyDeliverable: "Protokol One Voice",
    scope: [
      "Menjamin “one government, one voice” (atau one institution, one voice).",
      "Mengkoordinasikan pesan antar kementerian/lembaga atau antar unit.",
      "Menyusun protokol koordinasi dan escalation.",
      "Menjadi penghubung antara pusat dan daerah (jika relevan).",
      "Mengelola joint planning untuk kampanye lintas instansi.",
    ],
    deliverables: [
      "Protokol Koordinasi Komunikasi Lintas Kementerian",
      "Joint Communication Plan (untuk isu lintas sektor)",
      "Escalation Matrix",
      "Minutes & Action Plan dari rapat koordinasi strategis",
      "Alignment Checklist sebelum rilis besar",
    ],
    inti: "Peran ini menyambungkan kementerian, unit, serta pusat dan daerah agar bicara dengan satu suara.",
    color: "var(--chart-2)",
  },
  {
    key: "evaluasi",
    no: 5,
    name: "Measurement & Evaluation Lead",
    alt: "Strategic Level",
    short: "Measurement & Evaluation",
    cluster: "sistem",
    pdf: "3.6",
    focus: "Dampak & pembelajaran",
    horizon: "Kuartalan/Tahunan",
    span: [3, 12],
    keyDeliverable: "Impact Report",
    scope: [
      "Menentukan KPI dan indikator keberhasilan komunikasi (lebih ke outcome daripada output).",
      "Mengevaluasi dampak kampanye dan aktivitas komunikasi terhadap tujuan kebijakan.",
      "Memberikan rekomendasi perbaikan strategi berdasarkan hasil evaluasi.",
      "Membangun sistem pelaporan yang berguna bagi pimpinan.",
    ],
    deliverables: [
      "Strategic KPI Framework",
      "Quarterly / Annual Communication Impact Report",
      "Post-Campaign Evaluation (fokus outcome)",
      "Rekomendasi penyesuaian strategi berdasarkan data",
      "Learning & Improvement Notes",
    ],
    inti: "Hasil evaluasi kembali ke strategi, sehingga divisi belajar dari setiap kampanye.",
    color: "var(--chart-5)",
  },
];

export const unitOf = (key: UnitKey): OrgUnit =>
  UNITS.find((u) => u.key === key)!;
export const isUnitKey = (v: unknown): v is UnitKey =>
  UNIT_KEYS.includes(v as UnitKey);
