# Laporan harian otomatis (Daily Brief, Media Summary, Media Summary MBG/BGN)

Tanggal: 23 Okt 2026. Permintaan Reza via Lark: automation untuk menghasilkan laporan seperti tiga PDF 20 Okt.
Rujukan (di luar git, jangan disalin ke repo): `~/Documents/ALVA/Project/bakom-reference/pdfs/`
`Daily_Brief.pdf` (21 hlm), `Media_Summary.pdf` (20 hlm), `Media_Summary_MBG.pdf` (24 hlm).

## Keputusan
1. **Tampilan dan cara kirim 100% mengikuti PDF rujukan**: A4 portrait, Nunito, sampul navy bergambar sirkuit,
   header navy + garis emas, kotak "DOKUMEN INTERNAL/TERBATAS", footer "BAKOM RI - Kedeputian I - <Judul> - Halaman n"
   + "Data per …", gauge Viral Meter, kartu dengan bar kiri berwarna, chip sentimen. Pengecualian dari DESIGN.md
   (gauge dan garis warna samping dilarang di dashboard) berlaku **hanya untuk PDF laporan ini**, karena klien
   meminta replika dokumen yang sudah mereka pakai. Dashboard tidak berubah.
   Nama file sama: `Daily_Brief_Bakom_20Okt2026.pdf`, `Media_Summary_Bakom_20Okt2026.pdf`,
   `Media_Summary_MBG_Bakom_20Okt2026.pdf`. Dikirim sebagai lampiran PDF (Lark) + bisa diunduh di dashboard.
2. **Tanpa angka karangan.** Semua angka dari DB. Narasi ditulis LLM (Claude via API) hanya dari data yang diberikan;
   setiap angka di keluaran LLM wajib ada di data masukan, kalau tidak kalimat itu dibuang. Tanpa kunci API,
   narasi diisi kalimat faktual deterministik dari data (bukan karangan). Bagian tanpa sumber data tampil dengan
   gaya yang sama dan catatan "Sumber belum terhubung".
3. **Gambar pihak ketiga**: foto tokoh dari Wikimedia Commons (domain publik/CC, kredit di halaman Sumber, inisial
   bila tidak ada), logo media = favicon resmi, tangkapan layar berita diambil Playwright. Ikon seksi = SVG garis
   sendiri (bukan paket Envato). Latar sampul = SVG sirkuit buatan sendiri.
4. **Alur**: iMac OLRANGE menjalankan pipeline harian langsung ke Neon (tanpa salin penuh bakom_dev → Neon, yang akan
   menghapus approval/akun yang dibuat di live). ±07.10 WIB setelah edisi ditutup: ingest → label → score →
   bangun data → tulis narasi → render HTML → PDF (Chrome lokal) → simpan ke `generated_reports` (status `draft`).
   Analis menyetujui di dashboard → `published` → semua peran bisa unduh; bila Lark diaktifkan, PDF terbit dikirim
   ke chat yang dikonfigurasi.
5. **Unduh untuk klien**: tombol utama "Unduh Daily Brief" di Overview dan Laporan, URL tetap
   `/api/laporan/harian/pdf?jenis=daily` (dan per tanggal), PDF dilayani dari DB (tidak perlu Chrome di Vercel), dicatat
   di log audit. Viewer hanya melihat yang terbit.

## Kontrak kode
Paket `pipeline/bakom_pipeline/reports/`:
- `render.py` — `render_html(kind, data) -> str` (HTML mandiri: CSS, font, gambar inline) dan
  `html_to_pdf(html, out_path)` (Playwright Python, Chrome sistem, A4, margin 0, `printBackground`).
- `templates/base.html.j2` (sampul, kerangka halaman, header/footer), `templates/_components.html.j2` (makro bersama:
  section_header(eyebrow, title, icon), temuan_kunci, arahan_box, card, chip, gauge, do_dont, pesan_kunci, table,
  footnote), `templates/pages/<page_type>.html.j2` (satu file per jenis halaman, dipakai lintas laporan).
- `charts.py` — fungsi SVG murni (tersedia di template sebagai `chart.*`).
- `assets/` — font Nunito (OFL), segel Bakom (salinan `web/public/brand/bakom-seal.png`), ikon seksi, latar sampul,
  `tokoh/` (foto + `credits.json`), `media/` (logo + `credits.json`).
- Data laporan (JSON): `{kind, date, date_label, data_as_of, classification, title, cover:{…}, pages:[{type, …}]}`,
  `kind ∈ daily | media | mbg`. Halaman dirender berurutan sesuai `pages`; jenis halaman menentukan template.
- Fixture kebenaran: `pipeline/tests/fixtures/reports/{daily,media,mbg}_20okt.json` = isi PDF 20 Okt yang
  ditranskripsi. Render fixture harus identik secara visual dengan PDF rujukan (uji: render → `pdftoppm` →
  bandingkan halaman demi halaman).
- `build_daily.py`, `build_media.py` (dipakai juga untuk `mbg` dengan filter program) — DB → JSON yang sama bentuknya.
- `writer.py` — LLM (Anthropic Messages API lewat httpx, kunci `ANTHROPIC_API_KEY` dari Keychain `bakom-anthropic`),
  penjaga angka, fallback deterministik.
- `store.py` — simpan PDF + JSON ke `generated_reports`; `deliver.py` — kirim PDF terbit lewat lark-cli (mati kecuali
  `BAKOM_REPORTS_LARK_CHAT` diisi).
- CLI: `python -m bakom_pipeline report --kind daily|media|mbg [--date YYYY-MM-DD] [--fixture PATH] [--out DIR]
  [--store]`.

Migrasi `021_generated_reports`. Web: daftar + unduh + approve di `/laporan`, tombol di Overview, route API unduh.
Deploy iMac: `deploy/imac/` (setup, launchd, runbook).

## Keputusan pengguna (23 Okt, setelah rencana)
- Narasi: **Claude Code dulu** (`claude -p` headless di iMac dengan login Claude Code), bukan API key. API tetap opsi nanti.
- **Langsung terbit & kirim**: laporan harian otomatis berstatus `published` dan langsung dikirim ke Lark (tanpa approve).
  Analis tetap bisa menarik (unpublish) atau membuat ulang.
- **Apify harian nyala** dengan batas biaya per run (`maxTotalChargeUsd`).

- **Pengiriman utama = tombol unduh di dashboard** ("Unduh Daily Brief"), mengikuti tanggal yang dipilih di header
  (ganti tanggal → unduh laporan tanggal itu). Cadangan: kirim harian ke **DM Lark Erlangga sendiri** (bukan grup,
  bukan Reza).

## Terbuka
- iMac OLRANGE (Tailscale 100.84.10.73) sedang tidak terjangkau.
