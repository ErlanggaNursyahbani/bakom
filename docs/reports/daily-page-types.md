# Daily Brief: jenis halaman dan field data

Kontrak antara fixture `pipeline/tests/fixtures/reports/daily_20okt.json` (transkripsi `Daily_Brief.pdf`, 20 Okt 2026),
template `reports/templates/pages/<type>.html.j2`, dan `reports/build_daily.py`. Builder harus menghasilkan bentuk yang sama.
Bentuk induk lihat `docs/plans/2026-10-23-laporan-harian-otomatis.md`.

## Konvensi umum

| Hal | Aturan |
|---|---|
| Angka | Dalam JSON berupa angka biasa (`91.9`, `4406`). Template memformat gaya Indonesia: desimal koma (`91,9`), ribuan titik (`4.406`). Persentase disimpan 0–100. |
| Teks siap tampil | Field bertipe `str` ditampilkan apa adanya (sudah termasuk tanda kutip “…”, `Rp`, `T`, `…`). Template tidak menambah titik/kutip kecuali disebut di bawah. |
| `null` | Blok opsional yang bernilai `null` tidak dirender sama sekali (tanpa judul, tanpa ruang kosong). |
| `url` | Selalu ada, `null` bila tidak diketahui (PDF rujukan tidak punya anotasi tautan). Penanda tautan (`› tautan`, `buka tautan`) **tetap tampil** walau `url` null (teks bergaris bawah tanpa href). |
| `image` (tangkapan layar) | `null` di fixture → template menampilkan placeholder berukuran sama. Build live mengisi data URI. |
| Isu | Objek isu memakai field generik `key`, `label`, `vm`, `tier`, `level` (+ field tambahan per konteks). |
| `key` isu | Slug stabil: `2tahun`, `ihsg`, `demo`, `survei`, `karhutla`, `mbg`, `swasembada`, `sekolah_rakyat`, `kopdes`, `hilirisasi_bbm`, `hilirisasi`, `ckg`, `ijazah`, `korupsi`, `saudi`, `rumah`, `kabinet`, `danantara`, `lain` (isu lain). Dipakai untuk warna/urutan konsisten, bukan untuk ditampilkan. |
| `vm` | Viral Meter 0–100, 1 desimal. |
| `tier` | Turunan `vm`: `tinggi` (> 72), `sedang` (> 55 s.d. 72), `rendah` (≤ 55). Warna: tinggi merah, sedang emas, rendah abu-abu (gauge, bar kiri kartu, batang VM). |
| `level` | `"Waspada"` \| `"Siaga"` \| `"Krisis"` \| `null`. Chip: Waspada emas, Siaga merah bata, Krisis merah. Kode `L1/L2/L3` menurut urutan itu. |
| Sentimen (chip) | `sentiment` berisi label tampil: `"Positif"` (hijau-teal), `"Negatif"` (merah), `"Campuran"` (emas), `"Netral"` (abu-abu). |
| `tone` | Aksen warna: `pos` teal/hijau, `neg` merah, `warn` emas, `neutral` abu-abu. |
| `b` (butir berlabel) | `{lead: str\|null, text: str}`; dirender `<b>lead</b> text` (spasi di antaranya). `lead` null = butir biasa. |
| `footnote` | Baris kecil di bawah halaman (sebelum footer), `str` atau `null` (hal. 5 tidak punya). |
| `ref_page` | Hanya di fixture: nomor halaman PDF rujukan (2–21) untuk uji banding. Template mengabaikannya; builder tidak perlu mengisi. |

## Level dokumen

| Field | Tipe | Arti |
|---|---|---|
| `kind` | `"daily"` | Jenis laporan. |
| `date` | `str` ISO | Tanggal edisi (`2026-10-20`). |
| `date_label` | `str` | Di sampul dan header tiap halaman (`Selasa, 20 Oktober 2026`). |
| `data_as_of` | `str` | `20 Okt 2026, 07.30 WIB`. |
| `classification` | `{title, sub}` | Kotak merah muda "DOKUMEN INTERNAL / Tidak untuk disebarluaskan" (sampul kiri bawah, header kanan). |
| `title` | `str` | `Daily Brief`: judul sampul dan header. |
| `footer` | `{left, page_label, right}` | Footer: `"{left} - {page_label} {n}"` di kiri, `right` di kanan (`Data per 20 Okt 2026, 07.30 WIB`). `n` = nomor halaman fisik (sampul = 1). |
| `cover` | `{org, unit, lede, period_note}` | Sampul: `org` (emas, kapital), `unit`, paragraf `lede`, `period_note` di samping kotak klasifikasi. |
| `pages` | `list` | Halaman 2..n berurutan; `type` menentukan template. |

## Header halaman (semua jenis)

`header: {eyebrow: str, title: str, icon: str}`. `eyebrow` kecil emas kapital (boleh berisi `¹`), `title` navy tebal,
`icon` ikon garis di kiri judul. Kunci ikon yang dipakai: `bulb` (hal. 2), `chart` (3), `search` (4), `alert` (5–6),
`flag` (7, 19–20), `star` (8–11, agenda Prioritas), `shield` (12–17, agenda Tantangan), `mic` (18), `doc` (21).

## Jenis halaman

### `ringkasan` (hal. 2)

| Field | Tipe | Arti |
|---|---|---|
| `summary` | `str` | Kotak krem dengan garis emas: paragraf "Intinya: …". |
| `temuan_kunci` | `list[{label, text}]` | Judul tetap "TEMUAN KUNCI"; tiap butir: nomor bulat navy (urutan 1..n), `label` tebal di kolom kiri, `text` di kanan. |
| `arahan` | `{title, note, items}` | Kotak navy. `title` emas kiri, `note` kecil kanan. |
| `arahan.items[]` | `{when, text, owners: list[str]}` | Nomor emas; `when` emas tebal, `text` putih, `owners` teal digabung `" · "`. |
| `footnote` | `str` | |

### `media_monitoring` (hal. 3)

| Field | Tipe | Arti |
|---|---|---|
| `intro` | `str` | Paragraf pembuka. |
| `donuts` | `list` (2) | Kiri online, kanan sosial. |
| `donuts[].channel` | `"online"\|"sosial"` | |
| `donuts[].title` | `str` | Judul kecil di atas donat. |
| `donuts[].center_label` / `center_sub` | `str` | Teks tengah donat (tebal / kecil). |
| `donuts[].items[]` | `{key, label, pct}` | Irisan berurutan searah jarum jam dari jam 12; label persen dibulatkan (`19%`) di irisan, legenda `label` tebal + `pct` 1 desimal. Warna menurut urutan palet (navy, teal, emas, merah, biru-abu, mint, krem, abu, biru tua, abu muda untuk `lain`). Total 100. |
| `donut_caption` | `str` | Keterangan di bawah kedua donat. |
| `sentiment_bars` | `list` (2) | Batang bertumpuk horizontal, kiri online, kanan sosial. |
| `sentiment_bars[].title` | `str` | |
| `sentiment_bars[].items[]` | `{key, label, pct, pos, neu, neg}` | Panjang batang ∝ `pct` (label `19,3%` di ujung). `pos/neu/neg` = % nada di dalam batang (jumlah 100), urutan segmen teal, abu, merah. Semua `null` = nada belum terukur → batang abu penuh. Legenda tetap: Positif/Netral/Negatif. Nilai nada dibaca dari lebar piksel (perkiraan ±2). |
| `bullets` | `list[b]` | Butir bertitik emas di bawah grafik. |
| `footnote` | `str` | |

### `klaster_topik` (hal. 4)

| Field | Tipe | Arti |
|---|---|---|
| `columns` | `list` (2) | `{channel, title, cards}`; `title` di pita navy. |
| `columns[].cards[]` | `{key, title, sentiment, text}` | Kartu dengan bar kiri berwarna sesuai `sentiment`, chip `sentiment` kanan atas, `title` tebal, `text`. |
| `urgent` | `{title, issues}` | Judul emas kapital; tiga kartu. |
| `urgent.issues[]` | `{key, label, vm, tier, level, text}` | Kartu: bar kiri warna `tier`, `label` tebal, chip `level`, gauge setengah lingkaran dengan `vm` + "Viral Meter", lalu `text`. |
| `footnote` | `str` | |

### `potensi_isu` (hal. 5)

| Field | Tipe | Arti |
|---|---|---|
| `vm_chart` | `{title, thresholds: [55, 72], items}` | Batang horizontal skala 0–100, garis putus vertikal di tiap ambang (emas di 55, merah di 72). Legenda tetap: Tinggi (>72) / Sedang (55–72) / Rendah (≤55). |
| `vm_chart.items[]` | `{key, label, vm, tier}` | Urut menurun; warna batang = `tier`; nilai `vm` di kanan. Label grafik bisa beda dari label isu di tempat lain. |
| `trend_chart` | obj | Grafik garis indeks unggahan per jam. |
| `trend_chart.title` / `y_label` | `str` | Judul; label sumbu Y vertikal. |
| `trend_chart.baseline` | `number` | Garis titik horizontal (100). |
| `trend_chart.y_ticks` | `list[number]` | Gridline + label Y. |
| `trend_chart.x_ticks[]` | `{t, label}` | Posisi `t` (ISO jam WIB) dan label dua baris (`18/10` / `12.00`, dipisah spasi). |
| `trend_chart.t` | `list[str]` | Stempel jam ISO WIB tiap titik (47 titik, 18 Okt 07.00 – 20 Okt 05.00). |
| `trend_chart.series[]` | `{key, label, values: list[int]}` | Warna menurut urutan: navy, merah, emas, teal; legenda di atas. Nilai fixture dilacak dari piksel garis (perkiraan, celah tertutup garis lain diinterpolasi linier). |
| `trend_chart.note` | `str` | Paragraf di bawah grafik. |
| `groups` | `list[group]` | Lihat **group** di bawah. Hal. 5: satu grup `tinggi`. |
| `explainer` | `{title, intro: b, legend}` | Kotak abu dengan garis emas kiri + ikon gauge. `legend[]` = `{tier, lead, text}`; `lead` tebal diwarnai menurut `tier`. |
| `footnote` | `null` | Halaman ini tanpa baris sumber. |

**group** (dipakai `potensi_isu` dan `potensi_isu_lanjutan`):

| Field | Tipe | Arti |
|---|---|---|
| `tier` | `str` | Warna pita judul (tinggi merah, sedang emas, rendah abu). |
| `title` | `str` | Teks pita, mis. `VIRAL METER TINGGI · diprediksi naik/memuncak dalam 24 jam`. |
| `layout` | `"rows"\|"compact"` | `rows`: tiap isu satu baris (label tebal kiri, gauge kecil + chip `level`, `text` kanan, garis pemisah). `compact`: kartu kecil berjajar 4 per baris (gauge + `label` tebal + `text` kecil), tanpa chip. |
| `issues[]` | `{key, label, vm, tier, level, text}` | `level` null pada grup `rendah`. |

### `potensi_isu_lanjutan` (hal. 6)

| Field | Tipe | Arti |
|---|---|---|
| `groups` | `list[group]` | Hal. 6: `sedang` (`rows`), `rendah` (`compact`). |
| `notes` | `{title, items: list[str]}` | "¹ Catatan" + butir bertitik emas. |
| `level_defs` | `{title, items}` | `items[]` = `{level, code, text}`; chip lebar berwarna level berisi `"{level} (Level {n})"` (n dari `code`), teks definisi di kanan. |
| `rule` | `str` | Paragraf kecil aturan edisi. Di PDF rujukan bertumpuk dengan footnote (cacat render); template menaruhnya **di atas** `footnote`, tidak tumpang tindih. |
| `footnote` | `str` | |

### `program_prioritas` (hal. 7)

| Field | Tipe | Arti |
|---|---|---|
| `pro_kontra` | `{title, empty_label, items}` | Batang divergen: kontra merah ke kiri, pro teal ke kanan dari sumbu tengah, label % di ujung; header kolom "Kontra"/"Pro". |
| `pro_kontra.items[]` | `{key, label, pro, kontra}` | `pro`/`kontra` null → tampil `empty_label` abu ("percakapan sangat sedikit") di tengah. |
| `reading` | `list[b]` | Kolom kanan, judul tetap "Cara membaca". |
| `programs_title` | `str` | Judul emas grid kartu. |
| `programs[]` | obj | Grid 2 kolom. |
| `programs[].key` / `label` | `str` | Judul kartu tebal. |
| `programs[].medsos` | `{pro, kontra}\|null` | Baris kecil: `Medsos: pro 29% · kontra 71%`, atau `Medsos: percakapan sangat sedikit` bila null. |
| `programs[].berita` | `str` | Disambung `   Berita: {berita}`. |
| `programs[].tone` | `pos\|neg\|neutral` | Warna bar kiri kartu: `neutral` bila `medsos` null, `pos` bila pro ≥ kontra, selain itu `neg`. |
| `programs[].topics[]` | `{sentiment, label}` | 3 baris: chip sentimen + label. |
| `programs[].top` | `{kind, text, author, likes, url}` | `kind` = `unggahan`\|`komentar`\|`berita` → awalan tebal `Top unggahan:` / `Top komentar:` / `Top berita:`. Teks miring dalam kutip “…”. Lalu `({author}, {likes} suka)`; untuk `berita`, `likes` null → `({author})` dan **tanpa** `› tautan`; selain itu diakhiri `› tautan`. |
| `footnote` | `str` | |

### `agenda_sorotan` (hal. 8, 12, 15)

Tata letak: kolom kiri `panel`, kolom kanan `key_data` → "Perhatian Utama: Sorotan Media" (`sorotan`) → "Analisis Deepcontext" (`deepcontext`); `peta_narasi` selebar halaman di bawah.

| Field | Tipe | Arti |
|---|---|---|
| `panel.group` | `"PRIORITAS"\|"TANTANGAN"` | Pita atas panel: navy (PRIORITAS) atau merah (TANTANGAN). |
| `panel.key` / `label` | `str` | Nama isu besar navy tebal. |
| `panel.tugas_fungsi` | `list[str]` | "Tugas & Fungsi:" + daftar bernomor. |
| `panel.vm`, `panel.tier` | `number`, `str` | Gauge besar "Viral Meter" + label tier (`Tinggi`/`Sedang`, huruf awal kapital) di kanan gauge; angka `vm` berwarna tier. |
| `panel.level`, `panel.level_code` | `str` | "Level" → `"{level} ({level_code})"` besar, warna level. |
| `panel.porsi_kontra` | `int` | "Porsi kontra (berita+medsos)" → `41%` merah besar. |
| `panel.trend` | `str` | "Tren" → teks besar navy. |
| `key_data` | `{title, items}\|null` | Judul emas; kartu-kartu sejajar (4–5) dengan garis atas warna `tone`. `items[]` = `{value, label, tone}`: `value` besar berwarna `tone` (`neg` merah, `warn` emas), `label` kecil abu. |
| `sorotan` | `list[section]` | **section** = `{label, note, bullets: list[b]}`: `label` emas tebal kapital, `note` (opsional) disambung dengan spasi, huruf biasa (mis. `· hari ini genap…`, `(unggahan & komentar media sosial)`); butir bertitik emas. |
| `deepcontext` | `list[section]\|null` | Judul tetap "Analisis Deepcontext". |
| `peta_narasi` | `{title, columns}\|null` | Judul emas; 3 kartu dengan garis atas: `columns[]` = `{tone: gov\|media\|public, title, items: list[str]}` (gov teal, media emas, public merah); butir diawali `›`. |
| `footnote` | `str` | |

### `agenda_strategi` (hal. 9, 11, 13, 16)

Semua blok opsional, dirender berurutan: `deepcontext` → `clusters` → `strategi` → `kontra_narasi`.

| Field | Tipe | Arti |
|---|---|---|
| `deepcontext` | `list[section]\|null` | Sama seperti di `agenda_sorotan` (hal. 9). |
| `clusters` | `{title, items, reading}\|null` | Kiri: batang kluster; kanan: "Bacaan cepat" (`reading: list[b]`). |
| `clusters.items[]` | `{label, pct, kontra, netral, pro}` | Panjang ∝ `pct` (label `22%`); segmen merah/abu/teal = `kontra/netral/pro` % di dalam batang (jumlah 100). Legenda tetap Kontra/Netral/Pro. Label yang terpotong di PDF disalin apa adanya (berakhir `…`); builder boleh memberi label penuh, template memotong ±40 karakter. `pct` boleh berjumlah >100 (satu komentar bisa masuk >1 kluster). |
| `strategi` | obj\|null | Pita navy "Strategi Komunikasi"; dua kolom DO's (teal) / DON'Ts (merah). |
| `strategi.dos[]` | `{text, tag: str\|null}` | Daftar bernomor; `tag` → awalan `[{tag}] ` (mis. `[Baru 20 Okt] `). |
| `strategi.donts[]` | `{text, tag}` | Kartu merah muda bernomor (nomor merah tebal). |
| `strategi.kata_kunci` | `list[str]\|null` | "KATA KUNCI": pil abu. |
| `strategi.tagar` | `list[str]\|null` | "TAGAR": pil emas teks putih. |
| `strategi.pesan_kunci` | `list[str]\|null` | Kotak krem garis emas kiri "PESAN KUNCI 24 JAM", butir `›`. |
| `kontra_narasi` | `{title, targets}\|null` | Judul emas; grid 2 kolom kartu. |
| `kontra_narasi.targets[]` | `{target, picture, risk, claim, bukti, respons}` | `target` abu kapital (template meng-uppercase); chip `risk` (`tinggi` merah "Risiko tinggi", `sedang` emas "Risiko sedang"); `claim` tebal dalam kutip “…”; `Bukti:` tebal + `bukti`; `Respons:` teal tebal + `respons`. |
| `picture` | `{name, kind, photo_key}` | Gambar kiri kartu. `kind`: `person` (foto, `assets/tokoh/<photo_key>`), `logo` (`assets/tokoh/<photo_key>`), `icon` (ikon garis, `photo_key` = nama ikon: `people`, `globe`). Kunci di fixture: `prabowo`, `gibran`, `kemenkeu`, `kemenkop`, `bakom`, `bgn`, `kemenhut`, `danantara`, `kemenkes`, `kemlu`, `bnpb`, `people`, `globe`. Tanpa berkas → inisial dari `name`. |
| `footnote` | `str` | |

Pemakaian: hal. 9 = `deepcontext` + `strategi` (kata_kunci + tagar); hal. 11 = `clusters` + `kontra_narasi`;
hal. 13 = `clusters` + `strategi` (pesan_kunci); hal. 16 = `strategi` (pesan_kunci) + `kontra_narasi`.

### `agenda_bukti` (hal. 10, 14, 17)

Urutan: `screenshots` → `comments` → `kontra_narasi` (opsional, sama dengan di `agenda_strategi`).

| Field | Tipe | Arti |
|---|---|---|
| `screenshots[]` | `{title, items}` | Satu atau dua kelompok (judul emas). Item berjajar 3 per baris. |
| item `kind: "news"\|"social"` | `{kind, source, time, caption, stance, stats, url, image}` | Gambar (`image`, placeholder bila null) lalu keterangan kecil: `"{source}, {time}: {caption}"` (tanpa `source` → `"{time}: {caption}"`), lalu ` · {stats}` bila ada, ` ({stance})` bila ada (`pro`/`netral`/`kontra`), lalu ` › tautan`. |
| item `kind: "post_card"` | `{kind, platform, handle, time, text, stats, url, caption}` | Kartu teks (bukan gambar): chip `platform` navy, `handle` tebal, `time`, `text` dalam kutip, baris `{stats} · buka tautan`; `caption` kecil di bawah kartu. |
| `comments.pro` / `comments.kontra` | `{title, tone, items}` | Dua kolom; `title` (teal untuk pro, merah untuk kontra); `tone` = warna bar kiri kartu (`pos`, `neutral`, `neg`). |
| `comments.*.items[]` | `{platform, handle, time, text, likes, url}` | Chip `platform` ("Medsos"), `handle` tebal, `time` abu, `text` dalam kutip “…”, baris `{likes} suka · buka tautan`. |
| `kontra_narasi` | obj\|null | Hal. 14 saja. |
| `footnote` | `str` | |

### `agenda_usulan` (hal. 18)

| Field | Tipe | Arti |
|---|---|---|
| `rows[]` | `{tema, momentum, sentimen: {label, tone}, angle, kanal, jubir, waktu}` | Tabel, kepala navy tetap: Tema / Momentum / data / Sentimen / Angle pesan / Kanal / Jubir / K/L / Waktu. `tema` tebal; `sentimen.label` tebal diwarnai `tone` (`neg` merah, `pos` teal, `neutral` abu biasa). Baris belang abu/putih. |
| `priority_note` | `str` | Kotak krem garis emas kiri. |
| `footnote` | `str` | |

### `arahan_per_isu` (hal. 19, 20)

| Field | Tipe | Arti |
|---|---|---|
| `intro` | `str\|null` | Paragraf abu di atas kartu (hal. 19 saja). |
| `items[]` | `{key, label, vm, tier, level, waktu, tujuan, pesan_kunci, kanal, jubir, kpi, risiko}` | Kartu 3 kolom, bar kiri warna `tier`. Kiri: `label` tebal, gauge + `vm`, chip `level`, `waktu` teal tebal. Tengah: `Tujuan:`, `Pesan kunci:`, `Kanal:` (label tebal). Kanan: `Jubir / K/L:`, `KPI dipantau:` (label tebal navy), `Risiko:` (label tebal merah). |
| `jadwal` | `{title, days}\|null` | Hal. 20: judul emas; 3 kartu abu dengan garis atas `accent` (`red`, `navy`, `teal`); `days[]` = `{label, accent, items: list[str]}`; `label` tebal (warna `accent` untuk merah/teal, navy untuk navy); butir `›` merah. |
| `footnote` | `str` | |

### `sumber` (hal. 21)

| Field | Tipe | Arti |
|---|---|---|
| `columns` | `list[list[group]]` | Dua kolom; tiap **group** = `{title, links}`; `title` emas tebal kapital. |
| `links[]` | `{label, url}` | `› ` lalu `label` biru bergaris bawah (href bila `url`). |
| `footnote` | `str` | |

## Pemakaian per halaman rujukan

| Hal. | `type` | Isi |
|---|---|---|
| 1 | (sampul, `cover`) | |
| 2 | `ringkasan` | Ringkasan eksekutif |
| 3 | `media_monitoring` | Donat + batang sentimen |
| 4 | `klaster_topik` | Kartu klaster + 3 isu mendesak |
| 5 | `potensi_isu` | VM chart, tren per jam, grup tinggi, cara membaca |
| 6 | `potensi_isu_lanjutan` | Grup sedang/rendah, catatan, definisi level |
| 7 | `program_prioritas` | Pro/kontra + 8 kartu program |
| 8 | `agenda_sorotan` | 2 Tahun (PRIORITAS) + peta narasi |
| 9 | `agenda_strategi` | 2 Tahun: deepcontext + strategi (kata kunci, tagar) |
| 10 | `agenda_bukti` | 2 Tahun: tangkapan layar + komentar |
| 11 | `agenda_strategi` | 2 Tahun: kluster + kontra-narasi |
| 12 | `agenda_sorotan` | IHSG (TANTANGAN) + data kunci + deepcontext |
| 13 | `agenda_strategi` | IHSG: kluster + strategi (pesan kunci) |
| 14 | `agenda_bukti` | IHSG: tangkapan layar + kartu unggahan + komentar + kontra-narasi |
| 15 | `agenda_sorotan` | Karhutla (TANTANGAN) + data kunci + deepcontext |
| 16 | `agenda_strategi` | Karhutla: strategi (pesan kunci) + kontra-narasi |
| 17 | `agenda_bukti` | Karhutla: tangkapan layar + unggahan |
| 18 | `agenda_usulan` | Tabel 8 usulan agenda |
| 19 | `arahan_per_isu` | 5 isu + intro |
| 20 | `arahan_per_isu` | 3 isu + jadwal ringkas |
| 21 | `sumber` | Tautan rujukan |

## Catatan transkripsi

- Teks grafik (label batang, nilai donat, angka gauge) di PDF berupa path, bukan teks; nilainya dibaca dari gambar.
  Porsi nada (`pos/neu/neg`, `kontra/netral/pro`) diukur dari lebar piksel segmen (render 200 dpi), jadi perkiraan.
- PDF tidak memiliki anotasi tautan (diperiksa: tidak ada `/URI` di object stream), jadi semua `url` = `null`.
- Footer sumber hal. 14, 16, 21 menyebut "Envato Elements"; disalin apa adanya. Sesuai rencana, build live memakai ikon
  SVG sendiri, jadi builder sebaiknya tidak menulis kredit Envato.
