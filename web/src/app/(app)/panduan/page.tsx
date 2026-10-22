import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LevelChip, PageHeader, Reveal, SectionPanel, TierChip } from "@/components/ui";
import { PIPELINE_RULES, formulaText, levelRules, parseVmExample, tierBands, viralIndexText } from "@/components/panduan/model";
import { requireUser } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { getVmExample } from "@/lib/queries/issues";
import { getSettingRecord } from "@/lib/settings";

export const metadata: Metadata = { title: "Knowledge Management" };

const LEVEL_SURFACE = {
  waspada: "bg-gold-soft",
  siaga: "bg-negative-soft",
  krisis: "bg-negative-soft ring-1 ring-negative/40",
} as const;

const TIER_FILL = { grey: "bg-neutral-mark", gold: "bg-gold", red: "bg-negative" } as const;

const n = (v: number | null, digits?: number) => fmtNumber(v, digits === undefined ? {} : { digits });

/** Knowledge Management: escalation levels, how the Viral Meter is computed (live settings), glossary. */
export default async function PanduanPage() {
  await requireUser();
  const [meter, calibration, record] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("viral_calibration"),
    getVmExample(),
  ]);
  const cfg = meter.value;
  const cal = calibration.value;
  const example = record ? parseVmExample(record.provenance) : null;
  const versionLine = (label: string, r: { version: number; updatedAt: Date | null }) =>
    `${label} versi ${r.version}${r.updatedAt ? ` · ${fmtDate(r.updatedAt)}` : ""}`;

  return (
    <div className="space-y-6 md:space-y-8">
      <PageHeader
        className="mb-0 md:mb-0"
        eyebrow="Panduan & referensi"
        title={
          <>
            Siaga mulai dari VM {n(cfg.siagaVmMid)} dengan kontra {n(cfg.siagaKontraMid)}%;{" "}
            <span className="hl-negative">Krisis selalu ditetapkan analis</span>.
          </>
        }
        description="Cara membaca level eskalasi, cara menghitung Viral Meter, dan istilah yang dipakai di COMINT. Semua ambang dan bobot di halaman ini dibaca langsung dari pengaturan yang berlaku."
        meta={`${versionLine("Ambang Viral Meter", meter)} · ${versionLine("Kalibrasi", calibration)}`}
      />

      <Reveal className="space-y-6 md:space-y-8">
        <SectionPanel
          title="Cara membaca level eskalasi"
          description="Level tiap isu dihitung dari Viral Meter dan % kontra. Isu tanpa % kontra tidak diberi level."
        >
          <ol className="grid gap-3 md:grid-cols-3">
            {levelRules(cfg).map((r) => (
              <li key={r.code} className={cn("rounded-[var(--radius-md)] p-4", LEVEL_SURFACE[r.level])}>
                <p className="flex items-center gap-2">
                  <span className="num text-lg font-bold text-fg">{r.code}</span>
                  <LevelChip level={r.level} />
                </p>
                <p className="mt-2 text-sm text-fg">{r.when}</p>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-fg-muted">
            <span className="font-semibold text-fg">Tanpa level:</span> % kontra hanya dihitung dari minimal{" "}
            <span className="num">{n(PIPELINE_RULES.minLabelled)}</span> artikel tentang pemerintah yang sudah berlabel sikap; di bawah itu
            % kontra dan level kosong.
          </p>

          <h3 className="mt-6 font-display text-base font-extrabold text-fg">Tier Viral Meter</h3>
          <p className="mt-0.5 text-sm text-fg-subtle">Warna risiko di tabel isu, bar meter, dan peta panas.</p>
          <div aria-hidden className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            <span className={TIER_FILL.grey} style={{ width: `${cfg.tierGoldMin}%` }} />
            <span className={TIER_FILL.gold} style={{ width: `${cfg.tierRedMin - cfg.tierGoldMin}%` }} />
            <span className={cn("flex-1", TIER_FILL.red)} />
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {tierBands(cfg).map((b) => (
              <li key={b.tier} className="flex items-center gap-2">
                <TierChip tier={b.tier} />
                <span className="num text-fg-muted">VM {b.range}</span>
              </li>
            ))}
          </ul>
        </SectionPanel>

        <SectionPanel
          title="Cara menghitung Viral Meter"
          description="Viral Meter (0–100) mengukur seberapa ramai sebuah isu diberitakan dibanding isu lain dan dibanding hari-hari sebelumnya. Bukan ukuran setuju atau tidak setuju."
          meta={versionLine("Kalibrasi", calibration)}
        >
          <div className="space-y-1.5 rounded-[var(--radius-md)] bg-sunken px-4 py-3 font-mono text-sm text-fg">
            <p>{formulaText(cal)}</p>
            <p className="text-fg-muted">{viralIndexText(cal)}</p>
          </div>
          <p className="mt-2 text-sm text-fg-muted">Hasil dibatasi 0–100 dan dibulatkan satu desimal.</p>

          <div aria-hidden className="mt-4 hidden border-b border-line-strong pb-2 md:grid md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.6fr)] md:gap-4">
            <span className="label-caps">Komponen</span>
            <span className="label-caps">Yang diukur</span>
            <span className="label-caps">Skala dan nilai yang berlaku</span>
          </div>
          <dl className="mt-4 divide-y divide-line text-sm md:mt-0">
                <Row name="Porsi berita" what="Artikel isu ini dibagi semua artikel bertag isu di jendela edisi (24 jam).">
                  Skala log dari persentil {n(cal.lowPct)} (= 0) ke persentil {n(cal.highPct)} (= 100) nilai {n(cal.historyDays)} hari
                  terakhir; batas atas minimal {n(cal.share.floorHigh, 2)}. Riwayat kurang dari {n(cal.minHistoryDays)} hari atau{" "}
                  {n(cal.minHistoryPoints)} nilai: rentang tetap {n(cal.share.fallback[0], 3)}–{n(cal.share.fallback[1], 2)}.
                </Row>
                <Row name="Jangkauan media" what="Media berbeda yang memuat isu ini dibagi semua media yang memuat isu bertag.">
                  Skala yang sama; batas atas minimal {n(cal.reach.floorHigh, 2)}, rentang tetap {n(cal.reach.fallback[0], 2)}–
                  {n(cal.reach.fallback[1], 2)}.
                </Row>
                <Row name="Momentum" what="Artikel hari ini dibanding baseline isu yang sama.">
                  50 + 25 × log₂((artikel + 1) / (baseline + 1)), dibatasi 0–100. Baseline = rata-rata porsi isu di{" "}
                  {n(PIPELINE_RULES.momentumDays)} jendela sebelumnya × total artikel hari ini. Bernilai 50 bila riwayat kurang dari{" "}
                  {n(PIPELINE_RULES.minBaselineDays)} hari atau baseline di bawah {n(PIPELINE_RULES.minBaseDaily)} artikel.
                </Row>
                <Row name="Bonus pemicu" what="Lonjakan mendadak dalam satu jendela.">
                  +{n(PIPELINE_RULES.triggerBonus)} bila artikel minimal {n(PIPELINE_RULES.triggerRatio)}× baseline dan minimal{" "}
                  {n(PIPELINE_RULES.triggerMinArticles)} artikel.
                </Row>
          </dl>
          <p className="meta mt-3">
            Artikel dihitung unik per judul dan media · isu perlu minimal {n(PIPELINE_RULES.minIssueArticles)} artikel untuk diberi skor ·
            edisi D mencakup D−1 07.00 s.d. D 07.00 WIB
          </p>

          {record && example && (
            <>
              <h3 className="mt-6 font-display text-base font-extrabold text-fg">Contoh dari data asli</h3>
              <p className="mt-0.5 text-sm text-fg-subtle">
                {record.name}, edisi {fmtDate(record.date)}: VM tertinggi di edisi pipeline terbaru, dengan komponen yang tersimpan saat
                dihitung.
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <Step term="Porsi berita">
                  {n(example.share, 3)} ({n(example.articles)} artikel) → skala {n(example.shareScore, 1)}
                  <span className="text-fg-subtle"> · rentang {n(example.shareRefs[0], 3)}–{n(example.shareRefs[1], 3)}</span>
                </Step>
                <Step term="Jangkauan media">
                  {n(example.reach, 3)} ({n(example.outlets)} media) → skala {n(example.reachScore, 1)}
                  <span className="text-fg-subtle"> · rentang {n(example.reachRefs[0], 3)}–{n(example.reachRefs[1], 3)}</span>
                </Step>
                <Step term="Indeks viral">{n(example.viralIndex, 1)}</Step>
                <Step term="Momentum">
                  {n(example.momentum, 1)}
                  <span className="text-fg-subtle">
                    {example.momentumBasis === "none" ? " · belum ada baseline" : ` · baseline ${n(example.baseline, 1)} artikel`}
                  </span>
                </Step>
                <Step term="Bonus pemicu">+{n(example.triggerBonus)}</Step>
                <Step term="Viral Meter tersimpan">
                  <span className="font-bold text-fg">{n(record.vm, 1)}</span>
                  {example.calibrationVersion !== calibration.version && (
                    <span className="text-fg-subtle"> · dihitung dengan kalibrasi versi {example.calibrationVersion}</span>
                  )}
                </Step>
              </dl>
            </>
          )}
        </SectionPanel>

        <SectionPanel title="Glosarium istilah" description="Istilah yang muncul di modul COMINT, dengan arti yang dipakai sistem.">
          <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            {glossary(cfg.tierGoldMin, cfg.tierRedMin).map(([term, def]) => (
              <div key={term}>
                <dt className="font-display font-extrabold text-fg">{term}</dt>
                <dd className="mt-0.5 text-sm text-fg-muted">{def}</dd>
              </div>
            ))}
          </dl>
        </SectionPanel>
      </Reveal>
    </div>
  );
}

function Row({ name, what, children }: { name: string; what: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.6fr)] md:gap-4">
      <dt className="font-semibold text-fg">{name}</dt>
      <dd className="text-fg-muted">{what}</dd>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}

function Step({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line py-1.5">
      <dt className="text-fg-muted">{term}</dt>
      <dd className="num text-right text-fg">{children}</dd>
    </div>
  );
}

function glossary(gold: number, red: number): [string, string][] {
  return [
    ["BLUF", "Bottom Line Up Front: kesimpulan ditaruh paling atas, angka dan bukti di bawahnya."],
    ["Edisi", "Satu hari pantauan. Edisi D mencakup D−1 07.00 sampai D 07.00 WIB."],
    ["Edisi kurasi", "Edisi yang dimuat dari dokumen brief Bakom (Daily Brief, Media Summary, Peta Pernyataan); sumbernya ditulis sebagai nama PDF dan halaman."],
    ["Edisi pipeline", "Edisi yang dibuat otomatis dari berita yang dikumpulkan sistem; berisi Viral Meter, sentimen, dan berita, tanpa arahan analis."],
    ["Edisi berjalan", "Edisi esok hari yang terus diperbarui setelah pembekuan pukul 07.00, berisi 24 jam terakhir."],
    ["Viral Meter (VM)", "Skor 0–100 seberapa ramai isu diberitakan. Lihat cara menghitung di atas."],
    ["Tier", `Rendah (VM ≤ ${n(gold)}), Sedang (≤ ${n(red)}), Tinggi (> ${n(red)}). Dipakai sebagai risiko isu.`],
    ["Level", "Waspada (L1), Siaga (L2), Krisis (L3): status eskalasi isu."],
    ["% kontra / % pro", "Porsi artikel tentang pemerintah yang bersikap menentang / mendukung, dari label sikap per artikel."],
    ["Label sentimen sementara", "Label sikap satu kali dari judul berita sambil menunggu label Jev (TypeSafe); angka yang memakainya diberi tanda."],
    ["Momentum", "Perbandingan jumlah artikel hari ini dengan baseline isu yang sama; 50 = setara baseline."],
    ["Pemicu", "Peristiwa atau lonjakan yang menjelaskan perubahan VM; di edisi pipeline ditulis otomatis saat bonus pemicu berlaku."],
    ["Porsi daring / medsos", "Bagian isu dari seluruh pemberitaan daring / percakapan media sosial di edisi itu."],
    ["Register pernyataan", "Daftar pernyataan pejabat per edisi dari Peta Pernyataan, dengan sikap tiap pernyataan."],
    ["Sejalan", "Pernyataan sejalan dengan garis pemerintah pusat. Di Issue & Actor Discovery dihitung PRO pemerintah."],
    ["Perlu diselaraskan", "Pernyataan pejabat yang belum seragam dengan pesan pusat. Dihitung netral/campuran."],
    ["Menekan", "Pernyataan yang mendesak atau mengkritik pemerintah. Dihitung KONTRA pemerintah."],
    ["Netral", "Pernyataan informatif tanpa posisi. Dihitung netral/campuran."],
    ["Net sentimen", "Porsi positif dikurangi porsi negatif, −100 sampai +100. Berita dan komentar dihitung terpisah, tidak pernah digabung."],
    ["Arahan P1–P3", "Rekomendasi tindakan dari brief menurut prioritas: P1 tinggi, P2 sedang, P3 rendah."],
    ["Prinsip empat mata", "Brief hanya bisa disetujui orang yang tidak ikut menulis atau mengajukannya."],
    ["Sumber belum terhubung", "Bagian yang datanya belum masuk ke sistem. Ditampilkan kosong, tidak diisi angka contoh."],
  ];
}
