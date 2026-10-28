# Seed edisi 20 Oktober 2026

Data seed untuk Bakom COMINT, diekstrak dari empat produk harian klien edisi **Selasa, 20 Oktober 2026**:

| Produk | Berkas | Halaman | Data per |
|---|---|---|---|
| Daily Brief | `Daily_Brief.pdf` | 21 | 20 Okt 2026, 07.30 WIB |
| Media Summary | `Media_Summary.pdf` | 20 | 20 Okt 2026, 07.15 WIB |
| Media Summary MBG/BGN | `Media_Summary_MBG.pdf` | 24 | 20 Okt 2026, 07.00 WIB |
| Peta Pernyataan Pejabat (Karhutla) | `Peta_Pernyataan.pdf` | 70 | 20 Okt 2026, 07.15 WIB |

Semua nilai berasal dari teks PDF atau label angka yang tercetak pada grafik. Nilai yang tidak tercetak diisi `null`. Setiap record punya `"source": {"pdf", "page"}`, dengan nomor halaman PDF (1-based, sama dengan nomor di footer "Halaman N"). Beberapa record juga punya `field_sources` atau `url_source` bila sebuah field berasal dari halaman lain.

## Jumlah record

| Berkas | Record | Catatan |
|---|---|---|
| `edition.json` | 1 objek | headline, ringkasan, 5 temuan, `status_level` = Siaga, daftar 4 produk |
| `issues.json` | 16 | semua isu di grafik Viral Meter DB hlm. 5, `rank` 1–16 |
| `recommendations.json` | 60 | DB 21 (5 ringkas, 8 usulan agenda, 8 arahan per isu) · MS 14 · MBG 15 · PP 10 |
| `institutions.json` | 58 | K/L, aparat, pemda, DPR, negara lain, LSM/riset (+3 kemenko/kementerian dari Peta Pernyataan 26 Okt v2) |
| `officials.json` | 94 | 62 penutur di Peta Pernyataan + tokoh di MS/MBG + 7 pejabat dari Peta Pernyataan 26 Okt v2 (hlm. 4) |
| `statements.json` | 153 | **semua** pernyataan karhutla no. 1–153 (K1 34 · K2 54 · K3 32 · K4 33) |
| `official_sentiment.json` | 55 | `scope`: `umum` 18 (MS hlm. 12) · `mbg` 19 (MBG hlm. 15) · `karhutla` 18 (PP hlm. 3/12/54/58–60) |
| `outlets.json` | 36 | `scope`: `umum` 19 (MS hlm. 13–14) · `mbg` 17 (MBG hlm. 16–17) |
| `clusters.json` | 23 | 13 klaster MS (termasuk "Isu lain") + 10 sub-klaster MBG (prefiks `mbg-`) |
| `key_articles.json` | 64 | MS 26 · MBG 31 (25 nasional, 6 internasional) · tangkapan layar DB 7; 47 punya URL |
| `programs.json` | 8 | kartu program DB hlm. 7 |
| `series.json` | 32 | lihat daftar di bawah |
| `briefs.json` | 4 | `daily` 14 seksi · `media_summary` 10 · `topic` (MBG) 12 · `statement_map` 8 |

Seri waktu di `series.json`:
- `ms-score-narasi-harian`: 13–20 Okt (8 titik), MS hlm. 9
- `mbg-score-narasi-harian`: 13–19 Okt (7 titik; 19–20 Okt digabung), MBG hlm. 11
- `mbg-score-narasi-mingguan-30h`: 4 pekan 20 Sep–20 Okt (`ts` = awal pekan), MBG hlm. 13
- `mbg-volume-medsos-harian`: 15–19 Okt, dicetak dalam ribuan ("3,8 rb" menjadi 3800), MBG hlm. 18
- `karhutla-porsi-judul:<topik>` × 9: porsi judul 18–19 Okt vs 19–20 Okt, PP hlm. 8
- `vm-kl-karhutla:<k-l>` × 19: Viral Meter K/L isu karhutla; 5 K/L punya nilai 19 dan 20 Okt (PP hlm. 3), 14 lainnya hanya 20 Okt (PP hlm. 11)

## Konvensi

- Key dan slug memakai lowercase-kebab. `series_key` memakai format `nama` atau `nama:sub`. `institution_abbr` memakai singkatan seperti tercetak (mis. `Kemenko Polkam`, `ATR/BPN`) dan menjadi kunci referensi dari `statements`, `officials`, `issues.responsible_kl`, dan `official_sentiment`.
- Angka berupa angka JSON (91.9, bukan "91,9"). Persen ditulis sebagai 0–100. Score/net = % positif − % negatif.
- Tanggal ditulis `YYYY-MM-DD`. Waktu memakai ISO 8601 dengan offset WIB `+07:00`; konversi ke UTC dilakukan saat load.
- `sentiment` artikel: `positif|netral|negatif|null`. `alignment` pernyataan: `Sejalan|Perlu diselaraskan|Menekan|Netral`. `tier` isu dihitung dari VM: `red` (>72), `gold` (55–72), `grey` (≤55), dan cocok dengan warna batang di DB hlm. 5.
- Field tambahan di luar SEED SPEC, boleh diabaikan loader:
  - `statements`: `speaker_name`, `speaker_position` (seperti tercetak), `subtopic`, `period_tag` (`15–18 OKT`/`17–19 OKT`), `response_label`, `urls[]`, `url_source`
  - `official_sentiment`: `institution_abbr`, `scope`, `net_comments_like_weighted`
  - `outlets`: `scope`, `volume_rank`, `note`
  - `clusters`: `scope`, `issue_key`, `window`
  - `key_articles`: `cluster_key`
  - `programs`: `issue_key`, `snapshot.social_note`, `snapshot.news_sentiment` (MBG)
  - `recommendations`: `priority_label`, `goal`, `channel`, `risk`, `product`, `kind`, `cluster_key`. `priority` berisi urutan cetak dalam bloknya (1 = pertama).
  - `series`: `label`, `unit`, `note`, `points[].label`
  - `briefs`: `as_of`, `classification`, `topic_key`, `sections[].source_pages`
  - `edition`: `cover_sentence`, `status_note`, `level_rule`, `products`

## Cara ekstraksi dan validasi

- Tabel pernyataan (PP hlm. 20–50) diurai dari `pdftohtml -xml`, yang menyimpan posisi dan font, lalu glyph ligatur "fi" yang terpisah disambung kembali. **Alignment tidak tercetak sebagai teks.** Nilainya diambil dari warna isi sel "No" pada render 108 dpi, dicocokkan ke legenda. Hasilnya cocok dengan total yang dicetak PDF: 34 perlu diselaraskan, 15 menekan, 54 di klaster status.
- `is_new` = penanda BARU (19 butir, no. 135–153). `is_trigger` = penanda PEMICU (no. 118, 119).
- URL pernyataan diambil dari halaman Sumber PP (hlm. 62–66); 176 URL diverifikasi ada di teks PDF. URL artikel diambil dari MS hlm. 19 dan MBG hlm. 23. Semua file lolos `json.load`.

## Privasi

- Handle dan nama warga biasa tidak disimpan. Komentar atau unggahan warga yang dikutip ditandai "akun publik". Yang dipertahankan hanya handle media dan institusi (@kompascom, @Metro_TV, @tribunnews, @YLBHI, @BBCIndonesia, @CNNIndonesia, @DivHumas_Polri, @bakom.ri, @bnpb_indonesia).
- Nama yang dihapus: siswi dalam artikel NTB (MS hlm. 8), guru dalam judul berita Sekolah Rakyat (DB hlm. 7), dan nama yayasan dalam berita Sibolga.
- Nama korporasi dan pengusaha yang "terseret" menurut RRI (DB hlm. 15) diganti "sejumlah nama korporasi dan pengusaha". Alasannya DON'T laporan itu sendiri: jangan menyebut perusahaan sebelum proses resmi.
- Tabel sampel video dan akun di PP hlm. 13–17 dan daftar "jangkar komentar" di PP hlm. 66–69 berisi banyak handle warga, sehingga tidak disalin.

## Yang tidak diekstrak atau perlu perhatian

- **PDF tidak memuat hyperlink tertanam.** Teks "› tautan" di Daily Brief tidak membawa URL. Akibatnya `url` = null untuk 7 tangkapan layar DB, 9 artikel MBG yang tercetak "via Google News", dan 1 artikel MS (kempalan.com).
- **Batang grafik tanpa label angka tidak diekstrak:**
  - volume berita harian (MS hlm. 9, MBG hlm. 11)
  - linimasa per klaster (MS hlm. 10, MBG hlm. 12)
  - laju unggahan per jam DB hlm. 5 (seri jam-an tidak ada)
  - kluster komentar (DB hlm. 11, 13)
  - segmen sentimen per klaster (MS hlm. 3, MBG hlm. 4); skor dan porsinya ada di tabel hlm. 4/5
  - gelembung dan jaringan PP hlm. 9–10
  - tema komentar PP hlm. 13
  - grafik provinsi MBG hlm. 19 (hanya tabel kasusnya yang masuk brief)
- `outlets.articles` = null karena jumlah berita per media tidak dicetak.
- `issues.snapshot.vm_prev` = null untuk semua isu karena DB tidak mencetak VM edisi sebelumnya.
- `level` = null untuk 5 isu VM rendah (Ijazah, Korupsi, Saudi, 3 Juta Rumah, Kabinet).
- `kontra_pct` hanya tercetak untuk 6 isu dengan basis berbeda:
  - 2 Tahun 41%, IHSG 73%, Karhutla 86% = berita+medsos (hlm. 8/12/15)
  - Demo 93%, Kopdes 52% = tabel agenda hlm. 18
  - MBG 24/76 = komentar medsos (hlm. 7)
  - **Inkonsistensi di PDF:** 2 Tahun 41% (hlm. 8) vs 40% (hlm. 18–19). Seed memakai 41.
- `responsible_kl` mengikuti "Tugas & Fungsi" bila K/L tercetak (IHSG, Karhutla), selain itu mengikuti "Jubir / K/L" di halaman Arahan. Untuk 2 Tahun tercetak "KMP", yang bukan K/L, sehingga dipakai Bakom dan Kemensetneg. Isu tanpa arahan: `[]`.
- `edition.status_level` = Siaga diturunkan dari level tertinggi yang tercetak. PDF juga menyatakan tidak ada isu yang memenuhi Krisis (L3).
- `official_sentiment` scope karhutla: nilai bulat (mis. −68, +29) bila PDF hanya mencetak label grafik; desimal bila tercetak di teks.
- `statements` untuk 18 penutur institusional (Kemenhub, BMKG, KPK, NEA Singapura, dll.) berisi `official_slug: null`. Nama penutur tetap ada di `speaker_name`.
- Tahun tanggal pernyataan = 2026, sesuai keterangan PDF ("Tanggal = tanggal pernyataan, WIB, 2026").
- **Tabel "Peta kebutuhan komunikasi per K/L" (PP hlm. 24–26, 34–36, 43–44, 50–51) belum dipetakan** ke file mana pun. Isinya 22 butir dengan kolom pemilik data, status, kebutuhan pesan, dan kanal. Untuk memuatnya perlu file atau tabel baru.
- Data pangsa suara K/L (MS hlm. 16, MBG hlm. 20), volume berita per K/L (PP hlm. 7), dan pasangan jaringan K/L–topik (PP hlm. 10) hanya dimuat sebagai teks di `briefs.json`. Tidak ada file terstruktur dalam spec untuk data ini.
