# Samakan spesifikasi dengan COMINT v4.5 (source dari Reza)

Tanggal: 23 Okt 2026. Sumber: `strat4policy-bakom-comint-dashboard.zip` (v4.5, 22 Okt), diekstrak ke
`~/Documents/ALVA/Project/bakom-reference/source-v45/` (di luar git; jangan menyalin file dari sana ke repo).
Analisis beda per modul: tiga laporan agent 23 Okt (Overview/shell/login/geo; Org/President/K-L/KM/Admin;
Issue & Actor/Media/Program/Laporan).

## Keputusan pengguna
1. Fitur v4.5 yang datanya CONTOH/DUMMY dibangun ulang dengan **data asli** kita; yang tidak punya sumber sama
   sekali tampil `SourcePending` ("Sumber belum terhubung"). Tidak ada angka karangan.
2. Peran pengguna ikut v4.5: **5 tingkat** (Super Admin, Admin, Analyst, Operator, Viewer) dengan matriks izin.
3. Data asli Daily Brief 19 Okt (`data/analysis-pack-19okt.json`) dimasukkan sebagai **edisi kurasi 19 Okt**.
Tetap berlaku: tanpa gauge/donut (pakai bar meter), tanpa garis warna samping, tanpa emoji ikon, AA kontras,
auth/audit utuh, edisi kurasi 20 Okt tidak ditimpa.

## Lingkup per bagian

**A. Shell & login (v4.3)**: header = judul · tanggal · ⌘K · tombol status (titik + "SIAGA · 19 Okt") dengan
popover "Status & info paket" (level, catatan, edisi/paket, data per, H-n momen, jam WIB berdetik) yang **ikut
tanggal terpilih** · avatar dengan menu Logout; eyebrow & chip inline dihapus. Shortcut 1–8. ⌘K: grup Modul,
Tanggal, Report cepat, Panduan, Profiling aktor, Akun (Logout), "Buat report topik: …". Ticker: 8 isu teratas
semua level + paket, ikut tanggal, tetap bisa di-pause. Login: "Ingat saya" (sesi panjang), fitur "Profiling
aktor & jaringan SNA".

**B. Peran 5 tingkat**: migrasi role; matriks 12 kapabilitas × 5 tingkat (dari v4.5) dipetakan ke fitur nyata
(kelola pengguna, pengaturan, log audit, setujui/terbitkan laporan, buat draf, unduh PDF, tugaskan aksi, ubah status
aksi, profiling, ekspor, lihat modul); halaman Admin: kartu tier, matriks, aturan tier; demo `admin@test.com` =
Super Admin, `user@test.com` = Viewer. Semua server action memeriksa kapabilitas.

**C. Organisasi Deputi I (modul 8)**: hierarki Deputi I · Head of Strategy + 5 unit (teks dari PDF rujukan),
kartu unit + diagram horizon, matriks penugasan & follow-up (sumber: Arahan, rekomendasi isu kritis, pernyataan
K/L tidak selaras, aktor kontra berisiko, program Siaga, output laporan), RACI, SLA/tenggat, status
Baru/Dikerjakan/Selesai, filter, usulan PIC berbasis kata kunci, tombol **Tugaskan** (drawer) — disimpan di DB
dengan audit, bukan localStorage. Alur kerja strategis → taktis.

**D. Command Overview (v4.3)**: BLUF satu baris + status → **peta geo** (34 provinsi; skor = berita pipeline yang
menyebut provinsi + sentimen; "Provinsi paling disorot"; klik = drawer provinsi) → Viral Meter 5 isu teratas (bar
meter) → Temuan kunci (5, kalimat pertama) → Isu kritis (5 tab: analisis + 3 rekomendasi + Tugaskan) → Arahan
24–72 jam (Salin + Tugaskan) → panel **Detail** yang bisa dibuka (6 panel + "Buka semua").

**E. Issue & Actor (v4.5)**: satu kotak Profiling → laporan profil 19 bagian dirangkai dari data asli
(pernyataan, sebutan berita, sentimen, isu, jaringan) dengan "Celah data" jujur; unduh HTML/PDF; database aktor
(pejabat & instansi dari register + sebutan pipeline) dengan filter isu besar & PRO/NETRAL/KONTRA; SNA dari
relasi nyata (pejabat/instansi ↔ isu, sumber analysis-pack 19 Okt + register).

**F. Program & Media**: peta prioritas VM × net sentimen selebar penuh di atas tabel (tick, grid, label kuadran,
garis VM 55 berlabel, anti-tabrakan, versi HP bernomor + kolom #), aturan n<10; tabel portofolio + kolom yang ada
datanya. Media: kronologi dengan pilihan 2/3/5/7/10 hari + puncak/arah + tren 5 topik; Analyze Topic atas berita
pipeline; panel medsos terisi bila data Apify ada.

**G. Laporan, KM, President, K/L**: Laporan — 5 kartu Generate cepat (Daily Brief, Flash isu, President & VP,
Program, K/L) sebagai draf dari data, Report Topik Custom (berbasis aturan atas data nyata), unduh HTML.
KM — level L0–L4 lengkap (pemicu, aksi, penanggung jawab, ritme), ringkasan 1 kalimat per edisi, pustaka
referensi. President Watch — tabel metrik Bandingkan, net per topik. K/L — filter risiko & cari, sentimen per
kelompok, Gubernur paling disorot, teks aksi per tingkat. Import edisi 19 Okt.

## Urutan kerja
1. Tunggu agent Apify selesai (menyentuh pipeline, migrasi, halaman Media).
2. Paralel: A (shell/login), B (peran), C (Organisasi), E (Issue & Actor), F (Program/Media), G (Laporan/KM/
   President/K-L + edisi 19 Okt).
3. Setelah C: D (Overview v4.3 + geo, memakai tombol Tugaskan dari C).
4. Verifikasi menyeluruh (test, screenshot gelap/terang 320–1440, aturan keras), lalu sinkron Neon (migrasi baru)
   dan push.
