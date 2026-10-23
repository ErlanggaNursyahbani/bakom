# Media Summary & Media Summary MBG/BGN: jenis halaman dan field data

Kontrak antara fixture `pipeline/tests/fixtures/reports/media_20okt.json` (transkripsi `Media_Summary.pdf`, 20 hlm) dan
`mbg_20okt.json` (transkripsi `Media_Summary_MBG.pdf`, 24 hlm), template `reports/templates/pages/<type>.html.j2`, dan
`reports/build_media.py` (dipakai untuk `media` dan `mbg`). Builder harus menghasilkan bentuk yang sama.
Bentuk induk: `docs/plans/2026-10-23-laporan-harian-otomatis.md`. Konvensi yang sama dengan Daily Brief ada di
`docs/reports/daily-page-types.md`; bila berbeda, dokumen ini yang berlaku untuk `media`/`mbg`.

Kedua laporan memakai **nama jenis halaman dan nama field yang sama** untuk tata letak yang sama. Satu template per jenis
melayani keduanya; perbedaan MBG disebut di kolom "Varian MBG".

## Konvensi umum

| Hal | Aturan |
|---|---|
| Angka | Angka biasa di JSON (`34.2`, `456`). Template memformat gaya Indonesia: desimal koma (`34,2%`), ribuan titik (`3.800`). Persen disimpan 0–100. |
| `score` | Score Narasi Positif = % positif − % negatif, bilangan bulat −100..100. Tampil bertanda: `+14`, `0`, `−22` (minus U+2212, `chart.signed`). |
| Warna skor | `chart.tone(score)`: `pos` bila > 20 (hijau `--green`), `neg` bila < −10 (merah `--red`), selain itu `neu` (abu `--grey`). Berlaku untuk angka skor di tabel/kartu/ujung batang, cincin foto tokoh, lingkaran klaster di peta tokoh, bar kiri kartu tokoh, dan bingkai logo di peta kanal. Tidak disimpan di JSON. |
| `pos/neu/neg` | Porsi/jumlah sentimen. Segmen: positif hijau `#1F7A6E`, netral abu `#C3CAD4`, negatif merah `#C8231A`. Di kotak "jenis media" netral lebih gelap `#A6AEBA`. Nilai grafik dibaca dari piksel PDF (perkiraan ±1 unit / ±1 poin persen); label angka yang tercetak di PDF (skor, persen) tetap persis. |
| Sentimen chip | Field `sentiment` berisi label tampil `"Positif"` / `"Netral"` / `"Negatif"` (makro `c.chip` / `c.tone`). |
| `tone` | Di luar skor: `pos` / `neu` / `neg` (garis peta tokoh, kotak callout). |
| Teks | Semua `str` siap tampil apa adanya (kutip `"…"`, `Rp`, `±`, `–`, `≤` sudah di dalam teks). |
| `null` | Blok opsional `null` tidak dirender (tanpa judul, tanpa ruang). `[]` = daftar kosong, juga tidak dirender. |
| `url` | Selalu ada; `null` bila tidak ada tautan. PDF rujukan tidak punya anotasi tautan (pypdf: 0 `/Annots`), URL diambil dari teks halaman Sumber dan dipasangkan ke berita kunci menurut judul. |
| Tanggal | `articles[].date` ISO `YYYY-MM-DD`; template menampilkan `DD.MM.YYYY`. |
| Foto/logo | Tidak ada field gambar. Template memanggil `assets.tokoh_photo(name)` / `assets.media_logo(name)`; `None` → inisial (tokoh) atau lencana teks (media). |
| `footnote` | Baris "Sumber: …" kecil di atas footer (`base.html.j2`), `str` atau `null`. |
| `intro` | Paragraf abu kecil di bawah judul seksi, `str` atau `null`. Selalu ada di setiap halaman. |
| `ref_page` | Hanya di fixture: nomor halaman PDF rujukan (sampul = 1) untuk uji banding. Template mengabaikan; builder tidak perlu mengisi. |
| Koordinat | `x`, `y` di peta tokoh = pusat simpul dalam 0..1 terhadap **seluruh halaman A4** (bukan area konten), dibaca dari PDF. |

## Level dokumen

| Field | Tipe | media | mbg |
|---|---|---|---|
| `kind` | `str` | `"media"` | `"mbg"` |
| `date` | ISO | `2026-10-20` | sama |
| `date_label` | `str` | `Selasa, 20 Oktober 2026` (sampul + header) | sama |
| `data_as_of` | `str` | `20 Okt 2026, 07.15 WIB` | `20 Okt 2026, 07.00 WIB` |
| `classification` | `str` | `DOKUMEN INTERNAL` | `DOKUMEN TERBATAS` (baris kedua "Tidak untuk disebarluaskan" tetap di base) |
| `title` | `str` | `Media Summary` (header tiap halaman) | `Media Summary MBG/BGN` |
| `footer` | `str` format | `BAKOM RI - Kedeputian I - Media Summary - Halaman {n} dari {total}` | `BAKOM RI · Media Summary MBG/BGN - {date} · Halaman {n} dari {total}` (`{date}` = `20.10.2026`) |
| `accent` | `"gold"\|"teal"` | `gold` `#B8912F` / hi `#E2C77A` | `teal` `#2E8B84` / hi `#9FD3CC` |
| `cover` | obj | lihat di bawah | |
| `pages` | `list` | 19 halaman (hlm 2–20) | 23 halaman (hlm 2–24) |

`cover`: `{org, unit, eyebrow, title, date_label, lede, period_note}`. `eyebrow` `null` di media; MBG `MEDIA SUMMARY`
(warna accent-hi, di atas judul). `title`: media `Media Summary`, MBG `MBG/BGN`. Tanggal sampul emas di keduanya.

**Aksen (`accent`) dipakai untuk:** garis bawah header navy, garis pendek di sampul, warna tanggal di header
(`accent-hi`), bar kiri kotak Arahan. Yang **tidak** ikut aksen (sama di kedua laporan): eyebrow seksi emas, judul subbagian
emas kapital, kepala tabel teal `#2E8B84`, baris TOTAL merah `#EF2B20`, garis pemicu anotasi emas.

## Header halaman (semua jenis)

`header: {eyebrow, title, icon}` → `c.section_header(...)`. `eyebrow` emas kapital kecil, `title` navy tebal 2 baris maks.
Ikon (berkas di `assets/icons/`): `lightbulb` (ringkasan eksekutif), `pie` (peta/ringkasan sentimen), `list` (analisis
klaster), `document` (berita kunci), `clock` (linimasa, konteks 30 hari), `users` (peta tokoh), `globe-chat` (kanal media,
percakapan medsos), `search` (analisis tambahan, sebaran daerah, pangsa suara), `flag` (rekomendasi), `share` (sumber).

## Peta halaman

| Jenis | media (hlm) | mbg (hlm) |
|---|---|---|
| `ringkasan_eksekutif` | 2 | 2 |
| `ringkasan_sentimen` | – | 3 |
| `peta_sentimen` | 3 | 4 |
| `analisis_klaster` | 4 | 5 |
| `berita_kunci` | 5, 6, 7, 8 | 6, 7, 8, 9, 10 |
| `linimasa_7hari` | 9 | 11 |
| `linimasa_per_klaster` | 10 | 12 |
| `konteks_30hari` | – | 13 |
| `peta_tokoh` | 11 | 14 |
| `tokoh_rincian` | 12 | 15 |
| `peta_kanal_media` | 13 | 16 |
| `kanal_media_rincian` | 14 | 17 |
| `percakapan_medsos` | 15 | 18 |
| `analisis_tambahan` | 16 | – |
| `sebaran_daerah` | – | 19 |
| `pangsa_suara` | – | 20 |
| `rekomendasi` | 17, 18 | 21, 22 |
| `sumber_tautan` | 19 | 23 |
| `sumber_kredit` | 20 | 24 |

Blok yang dipakai lebih dari satu jenis (satu makro/partial): `overall` (donat), `chart` stacked per klaster,
`triggers` (daftar pemicu), `pangsa_suara`, `usulan`, `articles[]`.

---

## Jenis halaman

### `ringkasan_eksekutif`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `lede` | `str` | Kotak krem `--beige` dengan bar kiri emas: paragraf ringkasan. |
| `temuan_kunci` | `list[{label, text}]` (5) | `c.temuan_kunci(...)`: judul "TEMUAN KUNCI", nomor bulat navy 1..n, `label` tebal kiri, `text` kanan, garis pemisah. |
| `arahan` | `{title, note, items}` | `c.arahan_box(...)`: kotak navy, `title` emas tebal kiri, `note` kecil abu-terang kanan. |
| `arahan.items[]` | `{lead, text, tail}` (5) | Nomor emas; `lead` emas tebal, `text` putih, `tail` teal-terang tebal. media: `lead` = waktu (`20 Okt pagi–malam`), `tail` = K/L (`Kepala Bakom · Mensesneg · Kapolri`). mbg: `lead` = topik dengan titik dua (`Motor listrik:`), `tail` = tenggat (`Hari ini`, `≤ 24 jam`). |
| `footnote` | `str` | |

Varian MBG: bar kiri kotak Arahan teal (aksen). Label temuan ke-2 `Sub-klaster` (media `Klaster isu`).

### `ringkasan_sentimen` (hanya mbg, hlm 3)

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `table` | `{title, columns, rows}` | Judul emas kapital. Kepala tabel teal, teks putih tebal. **Urutan kolom PDF: Klaster, Positif, Negatif, Netral, Score**. |
| `table.rows[]` | `{label, pos, neg, neu, score, is_total}` | Persen 1 desimal + `%`; `score` bertanda. Label kapital tebal. `is_total` = baris merah `#EF2B20` teks putih tebal. |
| `table_note` | `str` | Keterangan kecil abu di bawah tabel. |
| `overall` | blok **overall** | Donat + legenda + butir (lihat di bawah). |
| `top_isu` | `{title, positif, negatif}` | Dua kolom: pita kepala hijau `Positif` / merah `Negatif`. `items[]` = `{title, sources}`: `"{n}. {title}"` tebal navy, `sources` kecil abu; garis pemisah antar-butir. |
| `footnote` | `str` | |

**Blok `overall`** (dipakai `peta_sentimen` media dan `ringkasan_sentimen` mbg):
`{title, pos, neu, neg, score, score_caption, legend: {pos, neu, neg}, bullets: list[str]}`. Kiri: panel abu muda berisi
donat (urutan irisan searah jarum jam dari jam 12: positif hijau, netral abu, negatif merah; label persen bulat putih di
irisan, mis. `34%`), tengah `+14` besar hijau (warna = tone skor) dan `score_caption` kecil. Kanan: `title` emas kapital,
tiga baris legenda (kotak warna, label tebal, persen 1 desimal abu), lalu `bullets` bertitik emas.

### `peta_sentimen`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str\|null` | media `null`; mbg berisi kalimat pengantar. |
| `overall` | blok **overall** \| `null` | media: ada (atas halaman). mbg: `null` (donat ada di `ringkasan_sentimen`). |
| `chart` | obj | Batang 100% bertumpuk horizontal per klaster. |
| `chart.title` | `str\|null` | Judul emas di atas grafik (media). mbg `null`. |
| `chart.score_header` / `porsi_header` | `str` | Kepala kolom kecil kanan: "Score Narasi Positif", "Porsi berita". |
| `chart.rows[]` | `{label, pos, neu, neg, score, porsi}` | Urut skor menurun (paling positif di atas). Segmen kiri→kanan: merah (neg), abu (neu), hijau (pos); label persen bulat di dalam segmen bila cukup lebar. Kolom kanan: `score` bertanda (warna tone, tebal bila tidak netral), `porsi` 1 desimal + `%` abu. `label` = nama pendek klaster. |
| `chart.legend` | `{neg, neu, pos}` | Legenda di bawah grafik: Negatif/kontra, Netral, Positif/pro. |
| `bullets` | `list[str]` | Butir bertitik emas di bawah grafik (mbg 5 butir; media `[]`). |
| `reading_note` | `str` | Kotak abu `--mist` "Cara membaca: …". |
| `footnote` | `str` | |

Fixture `chart.rows`: pos/neu/neg bulat dari label PDF; segmen tanpa label (sempit) diturunkan dari skor (`neg = pos − score`).

### `analisis_klaster`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `columns` | `list[str]` (5) | Kepala tabel teal: `Klaster`/`Sub-klaster`, Porsi, Score Narasi Positif (3 baris), Narasi positif utama, Narasi kritis utama. |
| `clusters[]` | `{label, porsi, score, narasi_positif, narasi_kritis}` | Urut porsi menurun ("Isu lain" terakhir di media). `label` tebal navy, `porsi` 1 desimal + `%`, `score` bertanda (warna tone, tebal bila tidak netral). Baris belang putih/`--zebra`. |
| `total` | `{title, label, pos, neu, neg, score}` | Judul emas (`TOTAL SENTIMEN 48 JAM` / `TOTAL SENTIMEN SEPEKAN`), lalu tabel 1 baris: kepala teal (Positif, Netral, Negatif, Score Narasi Positif), baris `label` merah `#EF2B20` teks putih tebal. |
| `footnote` | `str` | |

Varian MBG: 10 sub-klaster, tanpa "Isu lain".

### `berita_kunci`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `category_label` | `str` | Kata di meta: media `Kategori`, mbg `Kategori Berita`. |
| `sections[]` | `{group, heading, articles}` | Berurutan. |
| `sections[].group` | `str\|null` | Pita teal penuh lebar, teks putih tebal kapital awal (`1. MEDIA NASIONAL`, `2. MEDIA INTERNASIONAL (lanjutan)`). Hanya mbg; dirender sebelum `heading`. |
| `sections[].heading` | `str` | Judul klaster emas tebal kapital dengan bar kecil emas di kiri (sudah kapital di data). |
| `articles[]` | obj | Kartu tanpa bingkai dengan bar kiri berwarna sentimen (hijau/abu/merah). |
| `.title` | `str` | Tebal navy. |
| `.bullets` | `list[str]` | Butir bertitik emas. |
| `.date` | ISO | Meta kecil abu: `Tanggal: DD.MM.YYYY \| Sentimen: {sentiment} \| Sumber: {source}[ \| Penulis: {author}][ \| Editor: {editor}] \| {category_label}: {category}`. "Sentimen: X" tebal berwarna sentimen. |
| `.sentiment` | `"Positif"\|"Netral"\|"Negatif"` | |
| `.source` | `str` | Teks tampil, mis. `Metro TV (metrotvnews.com)`. |
| `.author` / `.editor` | `str\|null` | Segmen meta dilewati bila `null`. |
| `.category` | `str` | media = nama klaster; mbg = kategori berita umum (`Kesehatan Masyarakat`). |
| `.url` | `str\|null` | Tidak ditampilkan di halaman ini (daftar tautan ada di `sumber_tautan`). |
| `footnote` | `str` | |

Eyebrow halaman pertama `BERITA KUNCI`, berikutnya `BERITA KUNCI (LANJUTAN)`. Builder memecah daftar berita ke beberapa
halaman sehingga muat (≈7–9 berita per halaman).

### `linimasa_7hari`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `chart` | obj | Atas: garis skor harian (emas, titik bulat, label bertanda di atas tiap titik, judul `line_label` emas kecil kiri atas); bawah: batang bertumpuk jumlah berita per hari (dari bawah: hijau, abu, merah), sumbu Y 0..`y_max` tiap `y_step`, legenda Positif/Netral/Negatif kiri atas di dalam grafik. |
| `chart.days[]` | `{label, pos, neu, neg, score}` | `label` di sumbu X (`20 Okt (pagi)`, mbg `19–20 Okt`). `pos/neu/neg` = jumlah berita (perkiraan piksel). `score` = label garis (persis). |
| `triggers_title` | `str` | `PERISTIWA PEMICU` (emas). |
| `triggers[]` | `{date, text, tag}` | Baris: pil navy berisi `date` (putih tebal), `text`, chip teal muda kanan berisi `tag` (teks teal tebal); garis pemisah. |
| `note` | `str` | Kotak abu "Catatan: …". |
| `footnote` | `str` | |

Varian MBG: y_max 350 (media 1200); 7 hari (media 8).

### `linimasa_per_klaster`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `columns` | `int` | Panel per baris: media 3 (12 panel, 4 baris), mbg 2 (10 panel, 5 baris). |
| `x_labels` | `list[str]` | Label sumbu X semua panel, apa adanya dari PDF (media `13`…`19`, `18–19`; mbg `13`…`18`, `19–20`). |
| `score_label` | `str` | Awalan teks skor kanan atas tiap panel: `"{score_label} {signed(score_7d)}"`, warna tone. |
| `panels[]` | `{label, score_7d, y_max, series, annotations}` | Judul `label` navy tebal kiri atas; sumbu Y 0..`y_max` (skala tiap panel berbeda; gridline tipis); batang bertumpuk tiap hari (dari bawah hijau, abu, merah). |
| `panels[].series[]` | `{pos, neu, neg}` | Satu per `x_labels`. Jumlah berita (perkiraan piksel). |
| `panels[].annotations[]` | `{index, text}` | Label pemicu (teks navy kecil, 1–2 baris) dengan garis penunjuk emas tipis ke puncak batang `index`. |
| `footnote` | `str` | |

### `konteks_30hari` (hanya mbg, hlm 13)

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `line_chart` | `{title, y_min, y_max, y_step, points}` | Kiri: garis emas Score per minggu, titik bulat, label bertanda berwarna tone (`−27` merah, `0` abu, `+40` hijau); garis nol abu-biru; label X dua baris (`20–` / `29 Sep`). |
| `line_chart.points[]` | `{label, score}` | 4 minggu. |
| `share_chart` | `{title, categories, rows}` | Kanan: batang 100% horizontal per minggu; label persen di segmen ≥ 10%. |
| `share_chart.categories[]` | `{key, label, color}` | Urutan segmen & legenda (2 kolom × 3): `neg` merah, `orange` `#F27E4B`, `teal` `#2E8B84`, `navy` `#013448`, `gold` `#B8912F`, `neu` abu `#C9CDD6`. |
| `share_chart.rows[]` | `{label, shares: {key: pct}}` | Jumlah 100 (perkiraan piksel). |
| `triggers_title` / `triggers[]` | seperti `linimasa_7hari` | `PEMICU PER MINGGU`; `tag` `null` → tanpa chip. Pil navy lebih lebar (`30 Sep–6 Okt`). |
| `note` | `str` | Kotak abu "Bacaan: …". |
| `footnote` | `str` | |

### `peta_tokoh`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `network.cluster_value` | `"count"\|"score"` | Angka di lingkaran klaster: media = jumlah berita (`309`), mbg = skor 30 hari bertanda (`+86`, `−45`). |
| `network.nodes[]` | obj | |
| `.id` | `str` | Slug unik; klaster diawali `k-`. |
| `.kind` | `"tokoh"\|"lembaga"\|"klaster"` | tokoh: foto bulat dengan cincin tebal warna tone (inisial navy bila tanpa foto). lembaga (mbg): kotak putih sudut bulat, bingkai tebal warna tone, `label` navy tebal di dalam, `sublabel` abu kecil di bawah. klaster: lingkaran terisi warna tone (abu `#9097AB` untuk netral), angka putih tebal di tengah, `label` navy tebal di bawah (boleh 2–3 baris). |
| `.name` | `str` | Nama lengkap untuk `assets.tokoh_photo(name)`. |
| `.label` | `str` | Teks tampil (bisa lebih pendek dari nama kartu: `Gibran Rakabuming`, `Irma Suryani C.`, `DPR/ Komisi IX`). |
| `.sublabel` | `str\|null` | lembaga: `lembaga` / `LSM/think tank`. |
| `.count` | `int\|null` | tokoh media: baris kecil abu `"{count} berita"` di bawah nama. mbg `null` (tidak ditampilkan). |
| `.value` | `int\|null` | klaster: angka di lingkaran (lihat `cluster_value`). |
| `.score` | `int` | Menentukan warna (tone). Klaster media: skor 48 jam; mbg: skor 30 hari (= `value`). |
| `.initials` | `str\|null` | Inisial tetap bila tanpa foto (`SN`, `SA`: lingkaran navy, huruf emas). |
| `.x`, `.y` | `float` | Pusat simpul, 0..1 halaman A4. |
| `.hub` | `bool` | Simpul pusat (Prabowo / Sudaryono): foto jauh lebih besar (±2× klaster). |
| `network.edges[]` | `{source, target, weight, tone}` | Garis lurus semi-transparan tokoh → klaster; tebal ∝ `weight` (1..5); warna `pos` hijau-teal, `neg` merah, `neu` abu-biru. Garis di bawah simpul. |
| `footnote` | `str` | |

Ukuran lingkaran klaster di media ∝ jumlah berita (√), di mbg kurang lebih seragam. **Fixture: `edges` dan `weight` adalah
transkripsi perkiraan dari garis yang tergambar** (PDF tidak menyimpan datanya); posisi simpul dibaca dari gambar ±5 px.
Builder bebas menata ulang posisi (tata letak lingkaran: hub di tengah, klaster di cincin dalam, tokoh di cincin luar).

### `tokoh_rincian`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `cards[]` | `{name, role, score, count, note, kind, initials}` | Grid 2 kolom kartu bergaris kiri warna tone(skor). Avatar kiri: foto bulat (`assets.tokoh_photo(name)`), else `initials` (tokoh: lingkaran navy huruf emas; `kind: "lembaga"`: kotak navy sudut bulat, teks emas kecil kapital, mis. `KEJAGUNG`). `name` navy tebal; `score` besar bertanda kanan atas (warna tone); `count` → `"{count} berita"` kecil abu di bawah skor (media; mbg `null` tidak ditampilkan); `role` emas tebal kecil; `note` teks biasa. |
| `footnote` | `str` | |

Urutan kartu = urutan data (baris demi baris, kiri lalu kanan). Media 18 kartu, mbg 19 (kartu terakhir sendirian di kiri).
`initials` `null` + foto tidak ada → template membuat inisial dari `name`.

### `peta_kanal_media`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str` | |
| `scatter.x_label` / `y_label` | `str` | Label sumbu (Y vertikal). |
| `scatter.x_scale` | `"log"` | Sumbu X logaritmik. |
| `scatter.x_min`, `x_max`, `x_ticks` | `number` | Rentang dan label X. |
| `scatter.y_min`, `y_max`, `y_ticks` | `number` | Rentang dan label Y; garis nol abu. |
| `scatter.median_x` | `number` | Garis putus-putus vertikal. |
| `scatter.quadrants` | `{tl, tr, bl, br}` | Teks pojok dalam area plot: atas hijau tebal, bawah merah tebal. |
| `scatter.points[]` | `{name, berita, score}` | Logo (`assets.media_logo(name)`, kotak putih ±32pt berbingkai warna tone) dengan `name` kecil di bawah; tanpa logo → lencana teks (kotak sudut bulat berbingkai warna tone, nama tebal). Bila logo digeser agar tidak bertumpuk, titik kecil warna tone di posisi tepat + garis penghubung tipis. |
| `callouts[]` | `{tone, title, text}` (2) | Dua kotak abu berdampingan dengan garis atas tebal (`pos` teal, `neg` merah); `title` tebal warna yang sama. |
| `footnote` | `str` | |

Fixture: titik media di luar daftar `kanal_media_rincian` dibaca dari posisi gambar (perkiraan); 18/16 media teratas memakai
angka dari batang halaman rincian. Di PDF media, Bloomberg Technoz, Kompas.com, InfoPublik, inilah.com dll. tampil sebagai
lencana teks; dengan registry logo sekarang sebagian akan tampil sebagai logo (diterima).

### `kanal_media_rincian`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `bars` | `{title, x_max, x_step, legend, rows}` | Kiri, panel abu muda: batang bertumpuk horizontal jumlah berita per media (kiri→kanan merah, abu, hijau), skor bertanda kecil di ujung (warna tone), sumbu X 0..`x_max`; legenda vertikal kanan bawah di dalam panel. |
| `bars.rows[]` | `{name, pos, neu, neg, score}` | Urut volume menurun. Jumlah = jumlah berita (perkiraan piksel); `score` persis dari label. |
| `jenis` | `{title, rows, note}` | Kanan: per baris `label` tebal + `score` besar kanan (warna tone), `sublabel` kecil abu, lalu batang 100% tebal (merah, abu gelap, hijau). `note` = kotak krem bar kiri emas. |
| `jenis.rows[]` | `{label, sublabel, pos, neu, neg, score}` | Persen (jumlah 100). media 3 baris, mbg 4 (+ media berbahasa Inggris). |
| `perhatian` | `{title, bullets}` | Judul emas, butir bertitik emas. |
| `table` | `{title, columns, rows}` | Tabel bawah, kepala teal. |
| `table.rows[]` | `{media, score, klaster_terbanyak, paling_negatif}` | `media` tebal, `score` bertanda warna tone. |
| `footnote` | `str` | |

### `percakapan_medsos`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `lede` | `str` | Kotak krem bar kiri emas. |
| `charts[]` | `list` | Panel abu muda. media: 2 grafik berdampingan; mbg: 1 grafik (kiri) + `side` (kanan). |
| `charts[]` `kind: "narasi_per_isu"` | `{title, score_header, rows: [{label, pos, neu, neg, score}]}` | Batang 100% horizontal (kiri→kanan hijau, abu, merah), skor bertanda kanan (warna tone), sumbu 0–100%. |
| `charts[]` `kind: "stack_compare"` | `{title, bars: [{label, pos, neu, neg}]}` | Dua kolom 100% vertikal (dari bawah hijau, abu, merah), label persen di segmen. |
| `charts[]` `kind: "volume_harian"` | `{title, bars: [{label, value, value_label, highlight}], stack: {label, pos, neu, neg}}` | Kolom navy per hari (`highlight` = teal), `value_label` tebal di atas kolom (teks apa adanya: `4.0 rb` tertulis titik di PDF); di kanan satu kolom 100% `stack` (dari bawah hijau, abu, merah) dengan label 2 baris. |
| `legend` | `{pos, neu, neg}` | Legenda di bawah panel grafik. |
| `side` | `{title, bullets}\|null` | mbg: kolom kanan "VIRAL METER · YANG PALING RAMAI", butir bertitik emas. media `null`. |
| `themes` | `{title, items}` | Judul emas; baris: pil navy `tag` (putih tebal), `text`, `metric` abu kecil, chip `sentiment` (lebar tetap) kanan; garis pemisah. |
| `themes.items[]` | `{tag, text, metric, sentiment}` | media `metric` = `±3,1 ribu suka`; mbg `Viral Meter: Tinggi`. |
| `notes` | `{title, bullets}` | `CATATAN UNTUK BAKOM` / `CATATAN UNTUK BAKOM DAN BGN`, butir bertitik emas. |
| `footnote` | `str` | |

### `analisis_tambahan` (hanya media, hlm 16)

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `kata_pembingkai` | obj | Judul emas `1 · KATA PEMBINGKAI JUDUL`, `caption` abu. |
| `.positif` / `.negatif` | `{title, x_max, x_ticks, rows}` | Dua grafik berdampingan, judul tebal hijau / merah. Batang horizontal hijau / merah per kata, nilai `%` 1 desimal di ujung (warna sama, tebal); batang tipis abu di dalam (bagian bawah) = `pct_lawan`. |
| `.rows[]` | `{word, pct, pct_lawan}` | `pct_lawan` perkiraan piksel (0 = tidak ada batang tipis). |
| `.note` | `str` | Kotak abu di bawah kedua grafik. |
| `pangsa_suara` | blok **pangsa_suara** | Lihat di bawah. |
| `usulan` | blok **usulan** | |
| `footnote` | `str` | |

**Blok `pangsa_suara`** `{title, caption, x_max, x_step, rows, bullets}`: judul emas; kiri panel abu muda: batang bertumpuk
horizontal jumlah sebutan per lembaga (kiri→kanan merah, abu, hijau), label kecil di ujung `"{pct}% · {signed(score)}"`
berwarna tone (tebal bila tidak netral), sumbu X 0..`x_max`. Kanan: `caption` abu kecil, lalu `bullets` bertitik emas.
`rows[]` = `{label, pct, score, pos, neu, neg}`: `pct`/`score` persis dari label; `pos/neu/neg` jumlah sebutan (perkiraan).

**Blok `usulan`** `{title, items: [{title, text}]}`: judul emas; 4 kartu abu berjajar dengan garis atas teal tebal,
`title` teal tebal, `text` biasa.

### `sebaran_daerah` (hanya mbg, hlm 19)

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `chart` | `{title, x_label, x_max, x_ticks, legend, rows}` | Judul emas di atas. Kiri panel abu muda: batang bertumpuk horizontal per provinsi (kiri→kanan merah, abu, hijau), sumbu X dengan `x_label`; legenda vertikal kanan bawah. |
| `chart.rows[]` | `{label, pos, neu, neg}` | Jumlah berita 30 hari (perkiraan piksel), urut total menurun. |
| `bullets` | `list[str]` | Kolom kanan, butir bertitik emas. |
| `cases` | `{title, columns, rows}` | Tabel kepala teal: Provinsi, Lokasi dan skala kasus, Pekan berita, Sumber. |
| `cases.rows[]` | `{provinsi, kasus, pekan, sumber}` | `provinsi` tebal, `sumber` abu kecil. |
| `note` | `str` | Kotak abu "Arti bagi komunikasi: …". |
| `footnote` | `str` | |

### `pangsa_suara` (hanya mbg, hlm 20)

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `pangsa_suara` | blok **pangsa_suara** | Sama dengan media hlm 16 bagian 2. |
| `note` | `str` | Kotak abu "Arti bagi komunikasi: …" di bawah grafik. |
| `usulan` | blok **usulan** | |
| `footnote` | `str` | |

Catatan pemisahan: media menaruh kata pembingkai + pangsa suara + usulan dalam satu halaman (`analisis_tambahan`); mbg
memecahnya jadi `sebaran_daerah` (bagian 1) dan `pangsa_suara` (bagian 2 + usulan). Blok `pangsa_suara` dan `usulan`
identik; jadikan satu partial.

### `rekomendasi`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `intro` | `str\|null` | Halaman lanjutan `null`. |
| `cards[]` | obj | Kartu berbingkai tipis dengan bar kiri warna prioritas. |
| `.cluster` | `str` | Judul tebal navy. |
| `.priority` | `"Prioritas Tinggi"\|"Prioritas Sedang"\|"Prioritas Rendah"` | Chip kanan atas (`c.chip`): tinggi merah `--red-hi`, sedang emas, rendah teal. Warna bar kiri = warna chip. |
| `.tujuan`, `.pesan_kunci`, `.kanal`, `.juru_bicara`, `.waktu`, `.kpi` | `str` | Baris berlabel tebal: `Tujuan:`, `Pesan kunci:`, `Kanal/media:`, `Juru bicara:`, `Waktu (WIB):`, `KPI:` (label KPI emas). |
| `footnote` | `str` | |

### `sumber_tautan`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `items[]` | `{no, category, title, url, url_note}` | Daftar bernomor kecil: `"{no}. "` + `[{category}]` tebal emas + `title` + ` — ` + `url` biru bergaris bawah (href), atau `url_note` teks biasa bila `url` null (`tautan berita (via Google News)`, `kempalan.com (tautan langsung …)`). mbg: berita internasional ber-`category` berawalan `INT · `. |
| `footnote` | `str` | |

### `sumber_kredit`

| Field | Tipe | Arti / tampilan |
|---|---|---|
| `photos` | `{title, items}` | Judul emas; tiap baris kecil: `"{name} — {file} · {license}[ · {author}] — {url}"` (url biru). |
| `photos.items[]` | `{name, file, license, author, url}` | Builder: `assets.tokoh_credits(names)` (field `source` = `url`). |
| `logos` | `{title, text}` | Paragraf kecil. |
| `data` | `{title, text}` | Paragraf kecil; judul media `DATA DAN IKON`, mbg `DATA DAN CATATAN`. |
| `footnote` | `null` | |

## Catatan transkripsi

- Teks: diambil dari `pdftotext -layout` lalu disusun ulang (baris terbungkus digabung); dicek per halaman bahwa semua kata
  PDF ada di fixture (yang tersisa hanya label statis template dan angka yang di fixture berupa number).
- Angka grafik dibaca dari raster 200 dpi (`pdftoppm`) dengan pengukuran piksel; label angka yang tercetak dipakai persis.
  Pembulatan jumlah segmen disesuaikan agar skor hasil hitung cocok dengan label skor di PDF (±1).
- Peta tokoh (edges, weight) dan posisi titik media di luar 18/16 teratas: perkiraan visual.
- Teks PDF menyebut "Ikon seksi: paket ikon Envato"; fixture menyalin apa adanya. Builder menulis teks sumber yang benar
  untuk edisi baru (ikon garis sendiri, lihat rencana).
