# Revamp: tampilan dan menu mengikuti COMINT lama (command center)

Tanggal: 22 Okt 2026. Referensi: https://bakom-ops-dashboard.space.fast/ (v4.5 live, login) dan salinan lokal v4.0
(21 Okt) di `~/Documents/ALVA/Project/bakom-reference/` (di luar git; berisi data warga, jangan di-commit).

## Keputusan pengguna
- Desain ikut situs lama: command center gelap, aksen teal, kepadatan tinggi.
- Font ikut sumber Bakom: Nunito (judul, 800–900) + Nunito Sans (teks) + JetBrains Mono (angka, label, waktu).
- Gelap jadi default; tema terang tetap ada (tombol ganti tema dipertahankan).
- Menu ikut situs lama sepenuhnya: 7 modul bernomor + grup Sistem.

## DNA yang dibawa
- Latar `#050C17`, panel `#0B1828`/`#0E1E33`, garis `rgba(132,182,214,.13)`, sudut 14px, glow teal tipis pada elemen aktif.
- Aksen teal `#2EC4B6` (eyebrow, menu aktif, tombol utama); emas `#D4AF37` (chip); merah `#EF3B36` (alert, Siaga/Krisis);
  oranye `#E9741B`; biru `#4C9BE8`; hijau `#3BB273`. Varian terang diturunkan dari hue yang sama, kontras AA.
- Shell: sidebar modul 1–7 dengan nomor, grup Sistem; top bar = eyebrow `MODUL · …` + judul + Cari perintah ⌘K +
  pilihan tanggal/rentang + chip status (level nasional, momen, umur data); pita LIVE ALERT di bawah top bar.
- Komponen: kartu BLUF (kesimpulan + angka status besar di kanan), kartu KPI dengan angka mono besar berwarna tier,
  langkah "Alur Daily Brief Lite" bernomor, panel Arahan Tindakan berprioritas P1–P3.

## Tidak dibawa (melanggar aturan kita atau ditolak pengguna)
- Garis warna tebal di sisi kartu (dilarang CLAUDE.md) → latar bertint + glow.
- Gauge setengah lingkaran → bar meter yang sudah disetujui.
- Chip CONTOH/DUMMY di mana-mana; label vertikal "BLUF".
- Ticker yang tidak bisa dihentikan → bisa di-pause, diam saat reduced-motion.
- Angka/bagian karangan: bagian lama yang tidak punya sumber data di sistem kita tidak ditiru dengan data palsu;
  tampil sebagai "Sumber belum terhubung" atau tidak ditampilkan.

## Menu baru dan pemetaan ke halaman yang ada

| # | Modul (label lama) | Route | Isi dari halaman/data kita |
|---|---|---|---|
| 1 | Command Overview | `/` | Hari Ini sekarang + BLUF + Alur Daily Brief Lite (Ringkasan eksekutif, Media monitoring, Peta isu · Viral Meter, Sentimen, Tabel isu, Analisis & rekomendasi, Meter detail, Bukti) + Arahan Tindakan |
| 2 | President Watch | `/presiden` (baru) | Presiden & Wapres + Bandingkan: VM, volume berita, net sentimen, tren, topik teratas, pernyataan, berita terbaru (data pejabat + live mentions + label sementara) |
| 3 | K/L Watch | `/kl` (pindahan `/tokoh`) | Instansi, pejabat, register pernyataan ("tidak selaras"), profil pejabat `/kl/[slug]`; `/tokoh*` di-redirect |
| 4 | Media & Social Watch | `/media` | Halaman Media & Bukti sekarang |
| 5 | Program Prioritas | `/program` | Halaman Program sekarang |
| 6 | Issue & Actor Discovery | `/isu` | Tabel isu + detail isu sekarang + klasifikasi aktor pro/kontra dari register pernyataan |
| 7 | Generate Report | `/laporan` | Halaman Laporan sekarang |
| Sistem | Knowledge Management | `/panduan` (baru) | Level eskalasi, cara menghitung Viral Meter (dari setting kalibrasi), glosarium |
| Sistem | Admin | `/admin/*` | Pengguna, Log Audit, Kesehatan Sistem, Pengaturan (sekarang) |

Belum dibawa: "Organisasi Deputi I" (menu ke-8 di v4.5; isinya belum terlihat karena di balik login), Social Network
Analysis, survei persepsi, geo per provinsi, video pendek: belum ada sumber datanya.

## Tahapan
1. **Sistem desain** (berurutan, dasar semua halaman): `DESIGN.md` diganti DNA di atas + bagian Provenance; token di
   `web/src/app/globals.css` (gelap default + terang); font via `next/font`; komponen shell baru (sidebar bernomor,
   top bar, ticker, BLUF, KPI card, step tabs, chip status); halaman `/design` diperbarui. Login ikut gaya lama.
2. **Menu & route**: sidebar 7 modul + Sistem, route baru `/presiden`, `/kl`, `/panduan`, redirect `/tokoh` → `/kl`.
3. **Halaman per modul** (paralel, satu agent per kelompok route yang tidak saling sentuh): Command Overview;
   President Watch; K/L Watch; Media + Program; Isu & Aktor + Laporan + Panduan. Tiap halaman: `impeccable`, lalu
   `hallmark audit`, lalu perbaikan.
4. **Verifikasi**: tsc, eslint, vitest, test:int; Playwright screenshot 320/768/1024/1440 gelap + terang untuk tiap
   modul; cek kontras AA; `KNOWN-ISSUES.md` diperbarui; build, restart :3800, push ke GitHub (auto-deploy Vercel).

## Risiko
- Revamp menyentuh hampir semua file UI; dikerjakan di branch `revamp/command-center`, digabung ke `main` setelah
  verifikasi supaya situs online tidak rusak di tengah jalan.
- Bagian lama yang mengandalkan data dummy akan terlihat lebih "kosong" daripada aslinya; itu disengaja (tanpa data palsu).
