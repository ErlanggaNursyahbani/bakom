# Klasifikasi Data — Bakom COMINT

Status: **usulan ALVA, perlu disahkan Walidata Bakom.** Tidak ada klasifikasi di dokumen ini yang berlaku sebelum disahkan.
Versi: 2026-10-21. Pemilik dokumen: ALVA Digital (penyusun), Walidata Bakom (pengesah).

## 1. Dasar dan istilah

- Permenkomdigi 5/2025 (pelaksanaan PP 71/2019) membagi data menjadi **terbuka**, **terbatas**, dan **tertutup** (Pasal 64) [VERIFY nomor pasal].
- Data terbatas wajib dienkripsi saat disimpan (Pasal 90) [VERIFY]. Saat dikirim, wajib melalui jaringan intra pemerintah (Pasal 91 ayat (2)) [VERIFY: apakah berlaku untuk akses pengguna ke aplikasi web lewat internet; lihat `keputusan-terbuka.md` butir 4].
- Akses ke data tertutup wajib dibatasi (Pasal 93) [VERIFY].
- Data yang diklasifikasikan wajib disimpan di wilayah NKRI (Pasal 87) [VERIFY cakupan "diklasifikasikan"].
- "Pemroses luar negeri" di dokumen ini: Apify (scraping TikTok/Instagram publik), TypeSafe API (pelabelan Jev), dan Claude/Anthropic (LLM). Lokasi masing-masing ada di `dpia-draft.md` §6.

Prinsip yang kami usulkan:

1. **Data publik mentah tetap terbuka. Penilaian Bakom atas data itu terbatas.** Judul berita adalah terbuka. Label "menekan" pada pernyataan seorang menteri adalah penilaian Bakom, sehingga terbatas.
2. **Klasifikasi tabel mengikuti kolom paling sensitif di dalamnya.**
3. **Data warga tidak disimpan.** Sesuai CONTRACT.md §1, nama dan handle warga biasa tidak boleh disimpan atau ditampilkan. Unggahan warga hanya hidup sementara di area staging pipeline, lalu menjadi angka agregat.
4. **Pemroses luar negeri hanya menerima data terbuka**, kecuali Bakom memberi pengecualian tertulis (lihat `keputusan-terbuka.md` butir 5 dan 6).

## 2. Lokasi penyimpanan dan enkripsi (berlaku untuk semua baris di §3)

| Lapisan | Kondisi saat ini | Yang dibutuhkan untuk data terbatas |
|---|---|---|
| Basis data PostgreSQL | Hanya `users.totp_secret` yang dienkripsi di tingkat aplikasi (AES-256-GCM, kunci `TOTP_ENC_KEY`). Kata sandi disimpan sebagai hash argon2id. Token sesi disimpan sebagai HMAC-SHA256. | Enkripsi volume/disk (mis. LUKS) atau enkripsi bawaan layanan DB di host yang disahkan. **Belum ada.** Pemilik: ALVA Ops + tim infra Bakom. |
| Cadangan (backup) | Belum ada prosedur. | Terenkripsi sebelum keluar dari server, disimpan di NKRI, kunci dipegang Bakom. |
| Staging pipeline (berkas mentah) | `data/raw/<sumber>/` (produksi: volume `pipeline_raw`), dihapus harian sesuai §4; handle warga dipseudonimkan (HMAC) sebelum ditulis. Enkripsi volume belum ada. | Volume terenkripsi, hapus otomatis sesuai retensi §4. |
| Transit pengguna ↔ aplikasi | TLS + HSTS di produksi (`next.config.ts`), cookie `__Host-` Secure. | TLS 1.2+ dan, bila Pasal 91(2) berlaku, akses lewat JIP/VPN. |
| Transit aplikasi ↔ DB | Belum dikonfigurasi. | TLS ke PostgreSQL bila DB di host terpisah. |

Lokasi fisik semua lapisan: **di NKRI, di host yang ditetapkan Bakom** (`keputusan-terbuka.md` butir 2). Sampai host ditetapkan, data produksi tidak boleh dimuat.

## 3. Matriks klasifikasi

Kolom "Akses": **A** = peran `admin`, **U** = peran `user`, **P** = proses pipeline (akun DB layanan), **O** = ALVA Ops (hanya untuk pemeliharaan, tercatat).
Kolom "Luar negeri": boleh dikirim ke Apify / TypeSafe / Claude?

### 3.1 Akun, keamanan, dan audit

| Data / tabel | Isi | Usulan kelas | Enkripsi | Akses | Retensi usulan | Luar negeri |
|---|---|---|---|---|---|---|
| `users` | email, nama, peran, hash kata sandi, rahasia TOTP | Terbatas (data pribadi staf + kredensial) | `totp_secret` AES-256-GCM; `password_hash` argon2id; sisanya ikut enkripsi disk | A (kelola), U (profil sendiri), O | Selama akun aktif + 1 tahun setelah dinonaktifkan, lalu dianonimkan. Baris tidak dihapus bila masih dirujuk `audit_log`. | Tidak |
| `sessions` | hash token, IP, user agent | Terbatas | Token disimpan sebagai HMAC | Sistem saja | Hapus harian setelah kedaluwarsa (`bakom-pipeline retention`); maks. 12 jam + 1 hari | Tidak |
| `login_attempts` | email/IP, waktu, hasil | Terbatas | Ikut disk | Sistem, A (investigasi) | 90 hari | Tidak |
| `audit_log` | siapa melakukan/melihat apa, IP, rantai hash | Terbatas. Usulan: pertimbangkan **tertutup** karena memperlihatkan pola kerja pimpinan. | Ikut disk; integritas lewat rantai SHA-256 + trigger append-only | A (baca), tidak ada yang bisa ubah | Minimal 2 tahun online, lalu arsip sesuai JRA Bakom [VERIFY JRA] | Tidak |
| `settings`, `settings_history` | ambang Viral Meter, 4-eyes | Terbatas (metodologi internal) | Ikut disk | A (ubah), U (baca dampaknya) | Permanen (berversi) | Tidak |
| Rahasia: `SESSION_SECRET`, `TOTP_ENC_KEY`, kunci API X/YouTube/Apify/TypeSafe/Anthropic, kredensial DB | — | **Tertutup** | Disimpan di secret store/berkas izin 600, tidak di repo | O (2 orang bernama), Bakom IT | Rotasi tiap 12 bulan dan segera setelah insiden | Tidak |
| Log server/proxy | IP, URL, waktu | Terbatas | Ikut disk | O, Bakom IT | 1 tahun [VERIFY standar BSSN] | Tidak |

### 3.2 Edisi, isu, dan rekomendasi

| Data / tabel | Isi | Usulan kelas | Akses | Retensi usulan | Luar negeri |
|---|---|---|---|---|---|
| `editions` | headline, ringkasan, temuan, status Waspada/Siaga/Krisis | Terbatas | A, U | 5 tahun, lalu arsip [VERIFY JRA] | Tidak |
| `issues` | daftar isu, K/L penanggung jawab | Terbatas (daftar pantau Bakom) | A, U, P | Permanen | Nama isu saja boleh ke Claude bila disahkan sebagai terbuka; default tidak |
| `issue_snapshots` | VM, tier, level, % kontra/pro, analisis, do/don't | Terbatas | A, U, P | 5 tahun | Tidak |
| `recommendations` | arahan, aktor K/L, KPI, risiko | Terbatas. Arahan untuk status **Krisis** atau yang menyebut pihak dalam proses hukum: usulan **tertutup**. | A, U | 5 tahun | Tidak |
| `series`, `series_meta` | tren VM, skor narasi, volume | Terbatas | A, U, P | 5 tahun | Tidak |

### 3.3 Tokoh, K/L, dan media

| Data / tabel | Isi | Usulan kelas | Akses | Retensi usulan | Luar negeri |
|---|---|---|---|---|---|
| `institutions`, `media_outlets` | nama dan jenis K/L, media | Terbuka | A, U, P | Permanen | Boleh |
| `officials` | nama, jabatan, instansi pejabat publik | Terbuka (informasi jabatan publik) | A, U, P | Permanen; perbarui saat jabatan berubah | Boleh |
| `statements` | ringkasan pernyataan publik, URL, **alignment**, `response_net` | Terbatas (kolom alignment dan respons). Teks pernyataan dan URL sendiri terbuka. | A, U, P | 5 tahun | Hanya teks + URL sumber (terbuka). Alignment tidak. |
| `official_sentiment` | net sentimen berita/komentar per pejabat/K/L | Terbatas. Sensitif secara politik. | A, U | 5 tahun | Tidak |
| `outlet_stats`, `clusters` | skor media, narasi positif/kritis | Terbatas | A, U, P | 5 tahun | Tidak |
| `articles` (judul, URL, cuplikan, outlet, waktu) | berita publik | Terbuka | A, U, P | 2 tahun online | Boleh (sumber pelabelan dan ringkasan LLM) |
| `articles` (sentiment, stance, kategori, isu, `is_key`) | label hasil analisis | Terbatas | A, U, P | 2 tahun | Tidak dikirim balik ke luar negeri |

### 3.4 Program dan laporan

| Data / tabel | Isi | Usulan kelas | Akses | Retensi usulan | Luar negeri |
|---|---|---|---|---|---|
| `programs`, `program_snapshots` | persepsi program prioritas, parafrase komentar teratas | Terbatas. `top_comment_paraphrase` wajib parafrase tanpa nama/handle warga. | A, U, P | 5 tahun | Tidak |
| `briefs`, `brief_versions`, `brief_approvals` (draf dan ditinjau) | isi brief, catatan perubahan, keputusan persetujuan | Terbatas | Draf: A + pembuat, penulis versi, dan yang pernah memberi keputusan. Diajukan/terbit: A, U (setiap pengguna bisa meninjau; 4-mata melarang penulis dan pengaju menyetujui). Ditegakkan di `canView` (`web/src/lib/reports/workflow.ts`). | Draf yang tidak terbit: 1 tahun. Versi terbit: 5 tahun [VERIFY JRA]. | **Tidak** (lihat catatan LLM di §5) |
| Brief terbit + PDF bertanda air | brief final untuk pimpinan | Terbatas. Brief bertanda "TERBATAS · Untuk Kepala Bakom dan pimpinan K/L": usulan dinaikkan menjadi **tertutup** bila Walidata setuju. | A, U; unduhan tercatat (`brief.download`) | PDF dibuat saat diminta. Salinan yang beredar mengikuti aturan penerima. | Tidak |
| Penanda tercetak di brief (`briefs.classification`) | saat ini "DOKUMEN INTERNAL", "DOKUMEN TERBATAS", "TERBATAS · Untuk …" | Perlu diseragamkan ke tiga kelas resmi | — | — | — |

### 3.5 Pipeline dan sumber

| Data | Isi | Usulan kelas | Akses | Retensi usulan | Luar negeri |
|---|---|---|---|---|---|
| Unggahan warga mentah (X, YouTube, TikTok/IG via Apify) di staging | teks, handle, waktu, metrik interaksi | Terbatas + data pribadi | P saja; O hanya saat debug, tercatat | **Maks. 7 hari**, lalu hapus. Handle dipseudonimkan (HMAC dengan kunci rahasia) saat masuk. Tidak pernah masuk tabel aplikasi. | Apify: ya, karena Apify yang mengambilnya (data publik, lihat DPIA). TypeSafe: hanya teks yang sudah dibersihkan dari @handle, nomor telepon, email. Claude: **tidak**. |
| Daftar kata kunci, akun, dan tagar yang dipantau | daftar pantau Bakom | Terbatas | A, P | Permanen (berversi) | Terpaksa terkirim ke X, Google, Apify sebagai kueri. Perlu keputusan Bakom (`keputusan-terbuka.md` butir 6). |
| Respons mentah GDELT / Google News RSS / RSS media | metadata berita | Terbuka | P | 30 hari | Boleh |
| `pipeline_runs`, `source_status` | status job, jumlah baris, pesan galat | Terbatas (operasional) | A, P, O | 1 tahun | Tidak. Pesan galat wajib bebas token/kunci API. |

### 3.6 Artefak di luar basis data

| Artefak | Usulan kelas | Lokasi | Catatan |
|---|---|---|---|
| PDF sumber produk lama (`Daily_Brief.pdf`, `Media_Summary*.pdf`, `Peta_Pernyataan.pdf`) | Terbatas (mengikuti penanda tercetak) | Penyimpanan Bakom; tidak di repo publik | Memuat handle warga di PP hlm. 13–17 dan 66–69. Seed sudah tidak menyalinnya. |
| `data/seed/**` JSON | Terbatas | Repo lokal ALVA (tidak di-push) | Diekstrak dari PDF terbatas. Jangan dibagikan di luar tim. |
| Cadangan DB | Terbatas (kelas tertinggi isinya) | Host NKRI yang disahkan | Terenkripsi; uji pemulihan bulanan. |
| Ekspor bukti insiden | Terbatas atau tertutup | Penyimpanan Bakom | Lihat `respons-insiden.md` §5. |

## 4. Ringkasan retensi usulan

| Jenis | Retensi | Mekanisme |
|---|---|---|
| Unggahan warga mentah | ≤ 7 hari | Job retensi harian pipeline (`bakom-pipeline retention`, 02.30 WIB); handle dipseudonimkan saat masuk (`privacy.py`) |
| Respons sumber berita mentah | 30 hari | Job retensi harian pipeline |
| Sesi | sampai kedaluwarsa | Job retensi harian pipeline |
| Percobaan login | 90 hari | Job retensi harian pipeline |
| Artikel | 2 tahun online | Job arsip (belum ada) |
| Edisi, snapshot, brief terbit | 5 tahun online, lalu arsip | Mengikuti JRA Bakom [VERIFY] |
| Audit log | ≥ 2 tahun online, tidak pernah dihapus lewat aplikasi | Hash kepala rantai diekspor harian ke bucket Object Lock (`deploy/backup/backup.sh`); ekspor lama kedaluwarsa lewat lifecycle bucket |

Semua angka retensi adalah usulan. Keputusan akhir ada di `keputusan-terbuka.md` butir 9.

## 5. Catatan penting untuk pengesah

1. **Konsekuensi kebijakan "Claude hanya data terbuka".** Hampir semua hasil analisis (VM, alignment, sentimen, rekomendasi, isi brief) diusulkan terbatas. Artinya Claude **tidak boleh** dipakai untuk menyusun draf brief dari data aplikasi. Claude hanya boleh meringkas atau mengelompokkan berita publik (judul, cuplikan, URL). Bila Bakom ingin bantuan LLM untuk draf brief, pilihannya: LLM yang dijalankan di NKRI, atau pengecualian tertulis. Lihat `keputusan-terbuka.md` butir 5.
2. **Penanda di brief lama tidak seragam.** Seed memuat tiga gaya penanda yang berbeda. Kami usulkan penanda cetak diganti ke "TERBUKA", "TERBATAS", atau "TERTUTUP" sesuai keputusan Walidata.
3. **Uji konsekuensi UU KIP.** Bila suatu data dinyatakan tertutup, PPID Bakom biasanya perlu melakukan uji konsekuensi informasi yang dikecualikan (UU 14/2008 Pasal 17) [VERIFY keterkaitan dengan klasifikasi Permenkomdigi].
