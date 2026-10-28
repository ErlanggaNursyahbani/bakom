import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Chip, LevelChip, PageHeader, Reveal, SectionPanel, TierChip } from "@/components/ui";
import {
  OPS_DOCS,
  PIPELINE_RULES,
  editionSentence,
  escalationLevels,
  formulaText,
  levelExample,
  momentumText,
  parseVmExample,
  sourceDoc,
  tierBands,
  viralIndexText,
  type EscalationLevel,
} from "@/components/panduan/model";
import { requireUser } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { getVmExample } from "@/lib/queries/issues";
import { getLevelExample, listEditionLines, listSourceDocs } from "@/lib/queries/panduan";
import { getSettingRecord } from "@/lib/settings";

export const metadata: Metadata = { title: "Knowledge Management" };

const LEVEL_SURFACE: Record<EscalationLevel["code"], string> = {
  L0: "bg-neutral-soft",
  L1: "bg-gold-soft",
  L2: "bg-negative-soft",
  L3: "bg-negative-soft ring-1 ring-negative/40",
  L4: "bg-negative-soft ring-2 ring-negative/60",
};

/** Days listed under "Ringkasan 1 kalimat". */
const EDITION_LINES = 14;

const TIER_FILL = { grey: "bg-neutral-mark", gold: "bg-gold", red: "bg-negative" } as const;

const n = (v: number | null, digits?: number) => fmtNumber(v, digits === undefined ? {} : { digits });

/** Knowledge Management: escalation levels, how the Viral Meter is computed (live settings), glossary. */
export default async function PanduanPage() {
  await requireUser();
  const [meter, calibration, record, levelRow, lines, sources] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("viral_calibration"),
    getVmExample(),
    getLevelExample(),
    listEditionLines(EDITION_LINES),
    listSourceDocs(),
  ]);
  const cfg = meter.value;
  const cal = calibration.value;
  const example = record ? parseVmExample(record.provenance) : null;
  const levelEx = levelRow ? levelExample(levelRow, cfg) : null;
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
          title="Cara membaca level eskalasi L0–L4"
          description="Level tiap isu dihitung dari Viral Meter dan % kontra; L3 ditetapkan analis, L0 dan L4 berada di luar level yang tersimpan."
        >
          <ol className="divide-y divide-line">
            {escalationLevels(cfg).map((l) => (
              <li key={l.code} className="grid gap-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[11rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-5">
                <div className={cn("flex items-center gap-2 self-start rounded-[var(--radius-md)] px-3 py-2 lg:flex-col lg:items-start", LEVEL_SURFACE[l.code])}>
                  <span className="num text-lg font-bold text-fg">{l.code}</span>
                  {l.level ? <LevelChip level={l.level} /> : <Chip tone={l.code === "L4" ? "negative-solid" : "neutral"}>{l.name}</Chip>}
                </div>
                <div className="min-w-0 text-sm">
                  <p className="text-fg">{l.definition}</p>
                  <p className="mt-2 text-fg-muted">
                    <span className="font-semibold text-fg">Pemicu:</span> {l.trigger}.
                  </p>
                </div>
                <div className="min-w-0 text-sm">
                  <p className="label-caps">Usulan aksi BAKOM</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-fg marker:text-fg-subtle">
                    {l.actions.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
                <dl className="min-w-0 space-y-2 text-sm">
                  <div>
                    <dt className="label-caps">Penanggung jawab</dt>
                    <dd className="mt-0.5 text-fg">{l.owner}</dd>
                  </div>
                  <div>
                    <dt className="label-caps">Ritme</dt>
                    <dd className="mt-0.5 text-fg">{l.rhythm}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ol>
          {levelRow && levelEx && (
            <p className="mt-5 rounded-[var(--radius-md)] bg-accent-soft px-4 py-3 text-sm text-fg">
              <span className="font-semibold">Contoh membaca, dari data:</span> {levelRow.name} edisi {fmtDate(levelRow.date)}, VM{" "}
              <span className="num">{n(levelRow.vm, 1)}</span> dan kontra <span className="num">{n(levelRow.kontraPct, 1)}%</span>{" "}
              {levelEx.meets ? <>memenuhi syarat L2 Siaga ({levelEx.rule}).</> : <>tersimpan sebagai Siaga meski {levelEx.rule}: level edisi kurasi ditulis analis.</>} Bila
              muncul korban atau aksi meluas, analis dapat menetapkan L3 Krisis; L4 hanya ditetapkan Presiden.
            </p>
          )}
          <p className="mt-3 text-sm text-fg-muted">
            <span className="font-semibold text-fg">Tanpa level (L0):</span> % kontra hanya dihitung dari minimal{" "}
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

        <div id="vm" className="scroll-mt-28">
        <SectionPanel
          title="Cara menghitung Viral Meter"
          description="Viral Meter (0–100) ibarat speedometer isu: makin besar, makin banyak orang membicarakannya dan makin cepat bertambah. Dihitung dari berita, unggahan, interaksi video, dan laju 6 jam terakhir. Bukan ukuran setuju atau tidak setuju."
          meta={versionLine("Kalibrasi", calibration)}
        >
          <div className="space-y-1.5 rounded-[var(--radius-md)] bg-sunken px-4 py-3 font-mono text-sm text-fg">
            <p>{formulaText(cal)}</p>
            <p className="text-fg-muted">{viralIndexText()}</p>
            <p className="text-fg-muted">{momentumText()}</p>
          </div>
          <p className="mt-2 text-sm text-fg-muted">Hasil dibatasi 0–100 dan dibulatkan satu desimal.</p>

          <div aria-hidden className="mt-4 hidden border-b border-line-strong pb-2 md:grid md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.6fr)] md:gap-4">
            <span className="label-caps">Komponen</span>
            <span className="label-caps">Yang diukur</span>
            <span className="label-caps">Skala dan nilai yang berlaku</span>
          </div>
          <dl className="mt-4 divide-y divide-line text-sm md:mt-0">
                <Row name="Berita" what={`Artikel isu ini dalam ${n(PIPELINE_RULES.newsHours)} jam terakhir, unik per judul dan media.`}>
                  Skala log terhadap isu dengan artikel terbanyak di edisi yang sama: 100 × ln(1 + n) ÷ ln(1 + n teratas).
                </Row>
                <Row name="Unggahan" what={`Unggahan media sosial tentang isu ini dalam ${n(PIPELINE_RULES.postsHours)} jam (X, TikTok, Instagram, YouTube, Facebook, Threads).`}>
                  Skala log yang sama terhadap isu dengan unggahan terbanyak.
                </Row>
                <Row name="Interaksi video" what={`Suka + komentar + bagikan pada video isu ini dalam ${n(PIPELINE_RULES.videoHours)} jam (TikTok, YouTube, Reels).`}>
                  Skala log yang sama. Isu tanpa video bernilai 0 di komponen ini, sehingga Viral Meter-nya cenderung lebih rendah.
                  Komponen yang belum punya data di isu mana pun tidak dihitung.
                </Row>
                <Row name="Momentum" what={`Unggahan ${n(PIPELINE_RULES.momentumHours)} jam terakhir dibanding ${n(PIPELINE_RULES.momentumHours)} jam yang sama kemarin.`}>
                  50 + 25 × log₂((sekarang + 1) ÷ (kemarin + 1)), dibatasi 0–100: 4× kemarin = 100, seperempatnya = 0. Bila unggahan di
                  kedua jendela kurang dari {n(cal.momentumMinVolume)}, dipakai jumlah artikel; bila itu pun kurang, bernilai 50.
                </Row>
                <Row name="Bonus pemicu" what="Peristiwa terjadwal: sidang, aksi, tenggat.">
                  +{n(cal.triggerBonus)} pada tanggal pemicu yang dicatat analis di kalibrasi. Lonjakan ({n(PIPELINE_RULES.surgeRatio)}× kemarin,
                  minimal {n(PIPELINE_RULES.surgeMin)}) ditulis sebagai pemicu tanpa bonus.
                </Row>
          </dl>
          <p className="meta mt-3">
            Isu perlu minimal {n(PIPELINE_RULES.minIssueArticles)} artikel untuk diberi skor · edisi D mencakup D−1 07.00 s.d. D 07.00 WIB
          </p>

          {record && example && (
            <>
              <h3 className="mt-6 font-display text-base font-extrabold text-fg">Contoh dari data asli</h3>
              <p className="mt-0.5 text-sm text-fg-subtle">
                {record.name}, edisi {fmtDate(record.date)}: VM tertinggi di edisi pipeline terbaru, dengan komponen yang tersimpan saat
                dihitung.
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <Step term="Berita 24 jam">
                  {n(example.values.articles)} artikel ({n(example.outlets)} media) → skala {n(example.scores.articles, 1)}
                  <span className="text-fg-subtle"> · teratas {n(example.boardMax.articles)}</span>
                </Step>
                <Step term="Unggahan 24 jam">
                  {n(example.values.posts)} unggahan → skala {n(example.scores.posts, 1)}
                  <span className="text-fg-subtle"> · teratas {n(example.boardMax.posts)}</span>
                </Step>
                <Step term="Interaksi video 48 jam">
                  {n(example.values.video)} ({n(example.videoPosts)} video) → skala {n(example.scores.video, 1)}
                  <span className="text-fg-subtle"> · teratas {n(example.boardMax.video)}</span>
                </Step>
                <Step term="Indeks viral">{n(example.viralIndex, 1)}</Step>
                <Step term="Momentum">
                  {n(example.momentum, 1)}
                  <span className="text-fg-subtle">
                    {example.momentumBasis === "none"
                      ? " · volume 6 jam terlalu kecil"
                      : ` · ${n(example.momentumNow)} ${example.momentumBasis === "posts" ? "unggahan" : "artikel"} 6 jam (kemarin ${n(example.momentumPrev)})`}
                  </span>
                </Step>
                <Step term="Bonus pemicu">
                  +{n(example.triggerBonus)}
                  {example.triggerLabel && <span className="text-fg-subtle"> · {example.triggerLabel}</span>}
                </Step>
                <Step term="Viral Meter tersimpan">
                  <span className="font-bold text-fg">{n(record.vm, 1)}</span>
                  {example.calibrationVersion !== null && example.calibrationVersion !== calibration.version && (
                    <span className="text-fg-subtle"> · dihitung dengan kalibrasi versi {example.calibrationVersion}</span>
                  )}
                </Step>
              </dl>
            </>
          )}
        </SectionPanel>

        </div>

        <SectionPanel
          title="Indeks dan skor"
          description="Definisi angka yang muncul di modul lain, supaya dibaca dengan cara yang sama."
        >
          <dl className="grid gap-x-8 gap-y-5 md:grid-cols-3">
            <IndexCard term="Sentimen pejabat (net)">
              Porsi positif dikurangi porsi negatif (−100 s.d. +100) untuk satu pejabat atau instansi. Net berita dan net komentar
              dihitung terpisah dan tidak pernah digabung; keduanya membawa cakupannya (Umum, MBG, Karhutla) dan jumlah n bila
              tercetak. Di edisi kurasi nilainya dari brief Bakom; di edisi pipeline dari label sikap per berita (minimal{" "}
              <span className="num">3</span> berita berlabel per hari).
            </IndexCard>
            <IndexCard term="Skor peta provinsi" id="skor-provinsi">
              Jumlah berita pipeline di jendela edisi (D−1 07.00 s.d. D 07.00 WIB; pada rentang tanggal, seluruh jendela
              periode) yang menyebut nama provinsi, ibu kota atau kota/kabupaten besarnya di judul atau cuplikan (dateline
              kantor berita seperti &quot;JAKARTA –&quot; tidak dihitung), ditampilkan bersama net sentimen berita yang berlabel
              (di bawah <span className="num">10</span> berita berlabel tidak disimpulkan). Satu berita bisa menyebut beberapa
              provinsi. Warna peta mengikuti jumlah berita relatif terhadap provinsi tersibuk di layer itu. Skor provinsi dari
              tulisan analis tidak dicampur ke angka ini.
            </IndexCard>
            <IndexCard term="Risiko instansi (K/L Watch)">
              <span className="font-semibold text-fg">Tinggi</span> bila Viral Meter K/L di atas {n(cfg.tierRedMin)} atau ada pernyataan
              menekan; <span className="font-semibold text-fg">Sedang</span> bila VM di atas {n(cfg.tierGoldMin)} atau ada pernyataan
              yang perlu diselaraskan; selain itu <span className="font-semibold text-fg">Rendah</span>. Aksi per pernyataan: menekan atau
              pemicu respons negatif = hubungi humas dalam 6 jam; perlu diselaraskan = samakan data di rapat narasi.
            </IndexCard>
          </dl>
        </SectionPanel>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <SectionPanel
            title="Ringkasan 1 kalimat · brief per hari"
            description="Edisi kurasi memakai kalimat sampul brief Bakom; edisi pipeline disusun dari Viral Meter edisi itu."
            meta={`${n(lines.length)} edisi terakhir`}
          >
            <ol className="divide-y divide-line">
              {lines.map((e) => (
                <li key={e.date} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4">
                  <div className="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-1">
                    <Link
                      href={`/?d=${e.date}`}
                      className="num text-sm font-semibold text-fg underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                    >
                      {fmtDate(e.date, "EEE, d MMM")}
                    </Link>
                    <Chip tone={e.curated ? "brand" : "neutral"}>{e.curated ? "Kurasi" : "Pipeline"}</Chip>
                  </div>
                  <p className="text-sm text-fg">{editionSentence(e)}</p>
                </li>
              ))}
            </ol>
          </SectionPanel>

          <SectionPanel title="Pustaka referensi" description="Dokumen yang isinya tersimpan di COMINT, dengan jumlah data yang mengutipnya.">
            <ul className="space-y-4">
              {sources.map((d) => {
                const doc = sourceDoc(d.file);
                return (
                  <li key={d.file}>
                    <p className="font-display font-extrabold text-fg">{doc.title}</p>
                    {doc.description && <p className="mt-0.5 text-sm text-fg-muted">{doc.description}</p>}
                    <p className="meta mt-1">
                      {d.file} · {n(d.records)} data · edisi {d.first === d.last ? fmtDate(d.first, "d MMM") : `${fmtDate(d.first, "d MMM")}–${fmtDate(d.last, "d MMM")}`}
                    </p>
                  </li>
                );
              })}
            </ul>
            <h3 className="mt-6 label-caps">Dokumen operasional</h3>
            <ul className="mt-2 space-y-3">
              {OPS_DOCS.map((d) => (
                <li key={d.file}>
                  <p className="text-sm font-semibold text-fg">{d.title}</p>
                  <p className="text-sm text-fg-muted">{d.description}</p>
                  <p className="meta mt-0.5">docs/ops/{d.file}</p>
                </li>
              ))}
            </ul>
          </SectionPanel>
        </div>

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

function IndexCard({ term, id, children }: { term: string; id?: string; children: ReactNode }) {
  return (
    <div id={id} className={id ? "scroll-mt-28" : undefined}>
      <dt className="font-display font-extrabold text-fg">{term}</dt>
      <dd className="mt-1 text-sm text-fg-muted">{children}</dd>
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
    ["Viral Meter (VM)", "Skor 0–100 seberapa ramai isu dibicarakan (berita, unggahan, interaksi video) dan seberapa cepat bertambah. Lihat cara menghitung di atas."],
    ["Tier", `Rendah (VM ≤ ${n(gold)}), Sedang (≤ ${n(red)}), Tinggi (> ${n(red)}). Dipakai sebagai risiko isu.`],
    ["Level", "Waspada (L1), Siaga (L2), Krisis (L3): status eskalasi isu."],
    ["% kontra / % pro", "Porsi artikel tentang pemerintah yang bersikap menentang / mendukung, dari label sikap per artikel."],
    ["Label sentimen sementara", "Label sikap satu kali dari judul berita sambil menunggu label Jev (TypeSafe); angka yang memakainya diberi tanda."],
    ["Momentum", "Unggahan 6 jam terakhir dibanding 6 jam yang sama kemarin; 50 = sama dengan kemarin."],
    ["Pemicu", "Peristiwa terjadwal (bonus +5) atau lonjakan 6 jam yang menjelaskan perubahan VM."],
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
