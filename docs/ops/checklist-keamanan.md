# Checklist Keamanan Go-Live — Bakom COMINT

Acuan:
- **Peraturan BSSN 4/2021** tentang manajemen keamanan informasi dan standar teknis keamanan SPBE, termasuk standar aplikasi berbasis web. Pengelompokan area di bawah mengikuti pembacaan kami atas lampirannya [VERIFY nama area dan nomor butir].
- **Peraturan BSSN 8/2024** tentang audit keamanan SPBE [VERIFY judul dan cakupan].
- **OWASP ASVS 5.0** (rilis Mei 2025), target **Level 2**. Kolom "ASVS" menyebut bab (V1–V17).

Status: **Ada** = sudah ada di kode fondasi (`web/src/lib/auth/**`, `web/src/proxy.ts`, `web/next.config.ts`, `db/migrations/001_init.sql`). **Sebagian** = ada, tapi belum lengkap atau belum diverifikasi. **Belum** = harus dikerjakan, dengan pemilik.
Pemilik: **F** = fondasi, **R** = tim laporan, **AS** = tim admin-system, **P** = tim pipeline, **Ops** = ALVA Ops, **B** = Bakom.
Per 2026-10-21. Status wajib diperbarui sebelum rapat go-live.

## 1. Tata kelola dan manajemen keamanan informasi (BSSN 4/2021, manajemen keamanan)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 1.1 | Ruang lingkup dan penanggung jawab keamanan sistem ditetapkan | Belum | B: tetapkan pemilik sistem, PIC keamanan, dan DPO |
| 1.2 | Klasifikasi data disahkan | Belum | B (Walidata), dari usulan `klasifikasi-data.md` |
| 1.3 | DPIA disahkan | Belum | B (DPO), dari `dpia-draft.md` |
| 1.4 | Perjanjian pemrosesan data Bakom–ALVA dan kontrak sub-prosesor | Belum | B + ALVA |
| 1.5 | Prosedur insiden dan kontak terisi | Sebagian | `respons-insiden.md` ada; kontak [ISI] oleh B |
| 1.6 | Pendaftaran PSE lingkup publik dan domain go.id | Belum | B (`keputusan-terbuka.md` butir 3) |
| 1.7 | Audit/uji penetrasi sebelum go-live | Belum | B pilih jalur (`keputusan-terbuka.md` butir 7); Ops perbaiki temuan |

## 2. Pusat data dan infrastruktur (BSSN 4/2021, keamanan pusat data)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 2.1 | Host di NKRI, sesuai ketentuan cloud pemerintah / penyedia terdaftar Komdigi (Permenkomdigi 5/2025 Pasal 96–97 [VERIFY]) | Belum | B tetapkan host (butir 2); Ops |
| 2.2 | Enkripsi data terbatas saat disimpan (Pasal 90 [VERIFY]): volume DB, cadangan, staging pipeline | Belum | Ops. Saat ini hanya `totp_secret` (AES-256-GCM). |
| 2.3 | Cadangan terenkripsi, di NKRI, uji pulih bulanan | Belum | Ops |
| 2.4 | Hardening OS, patch berkala, port minimum (hanya 443 publik) | Belum | Ops |
| 2.5 | Akses admin server lewat bastion/VPN dengan MFA, tercatat | Belum | Ops + B |
| 2.6 | Rahasia di secret store, bukan di repo; `.env.local` di-gitignore | Sebagian | `.gitignore` ada (F). Secret store produksi belum (Ops). |

## 3. Jaringan (BSSN 4/2021, keamanan jaringan intra pemerintah)

| # | Butir | Status | ASVS | Bagaimana dipenuhi / pemilik |
|---|---|---|---|---|
| 3.1 | TLS 1.2+ untuk semua lalu lintas; HSTS | Sebagian | V12 | HSTS `max-age=31536000; includeSubDomains` di produksi (F). Konfigurasi TLS di reverse proxy belum (Ops). |
| 3.2 | Akses pengguna lewat JIP/VPN atau allowlist IP, bila Pasal 91(2) berlaku | Belum | V12 | B putuskan (butir 4) |
| 3.3 | TLS antara aplikasi dan DB bila beda host | Belum | V12 | Ops |
| 3.4 | Egress pipeline dibatasi ke domain sumber yang diizinkan | Belum | V13 | Ops + P |
| 3.5 | Rate limiting umum di reverse proxy/WAF | Belum | V2 | Ops. Throttling login sudah ada (lihat 4.4). |

## 4. Aplikasi berbasis web (BSSN 4/2021, standar aplikasi web; ASVS 5.0 L2)

### 4.1 Autentikasi (ASVS V6)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.1 | Hash kata sandi kuat | Ada | argon2id (`@lib/auth/password`) |
| 4.2 | MFA wajib untuk semua akun | Ada | TOTP; login pertama dipaksa enrol (`/setup-mfa`); proteksi replay via `totp_last_step` |
| 4.3 | Kebijakan kata sandi | Sebagian | Minimal 12 karakter + 3 dari 4 jenis karakter. ASVS 5.0 menganjurkan **tanpa** aturan komposisi dan pengecekan terhadap daftar kata sandi umum/bocor. Usulan: tambah daftar tolak, pertimbangkan hapus aturan komposisi. Pemilik: F. |
| 4.4 | Perlindungan brute force | Ada | 5 gagal / 15 menit per email, 20 per IP; 5 kode MFA salah mencabut sesi pra-MFA |
| 4.5 | Tidak membocorkan keberadaan akun | Ada | Jalur email tak dikenal berwaktu konstan |
| 4.6 | Reset MFA oleh admin tercatat dan mencabut sesi | Ada | `user.mfa_reset` + `revokeUserSessions` |
| 4.7 | SSO atau akun lokal | Belum diputuskan | B (butir 8) |

### 4.2 Sesi (ASVS V7)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.8 | Token acak, disimpan sebagai hash | Ada | `token_hash` = HMAC-SHA256(`SESSION_SECRET`, token) |
| 4.9 | Timeout | Ada | Idle 30 menit, absolut 12 jam, pra-MFA 10 menit |
| 4.10 | Atribut cookie | Ada | `__Host-bakom_session`, httpOnly, Secure, SameSite=Lax |
| 4.11 | Rotasi sesi setelah MFA; cabut sesi saat ganti peran/nonaktif/ganti sandi | Ada | `rotateSession`, `revokeUserSessions` |
| 4.12 | Logout mencabut sesi di server | Ada | `logoutAction` → `revokeCurrentSession` |

### 4.3 Otorisasi (ASVS V8)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.13 | Cek peran di server untuk setiap halaman, server action, dan route API | Sebagian | Pola `requireUser`/`requireAdmin`/`getApiUser` ada (F). Server action adalah endpoint publik; setiap tim wajib memanggilnya sendiri. Perlu uji integrasi per action (semua tim). |
| 4.14 | Halaman admin hanya untuk admin | Ada | `admin/layout.tsx` memanggil `requireAdmin()` (`notFound()` untuk non-admin) |
| 4.15 | Pemisahan tugas pada brief (4-mata) | Sebagian | **Aktif secara default** (migrasi 003). Penulis versi mana pun dan pengaju brief tidak boleh menyetujuinya. Sisa celah: admin bisa mematikan setelan (tercatat di audit) atau membuat akun kedua; belum ada peran peninjau terpisah (keputusan Bakom). |
| 4.16 | Peran DB aplikasi bukan pemilik tabel; tidak boleh DDL, DROP TRIGGER, atau menulis `audit_log` selain INSERT | Belum | F + Ops. Tanpa ini trigger append-only bisa dilepas oleh aplikasi yang diretas. |

### 4.4 Validasi, encoding, dan frontend (ASVS V1, V2, V3)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.17 | Query berparameter | Ada | Tagged template `postgres`; `sql.unsafe` hanya untuk migrasi |
| 4.18 | Validasi input di server | Sebagian | zod diwajibkan di CONTRACT.md §6; verifikasi per action (semua tim) |
| 4.19 | Tanpa HTML mentah tak tersanitasi | Sebagian | Aturan di CONTRACT.md §8. Renderer Markdown brief belum dipilih (R). |
| 4.20 | CSP ketat | Ada | Nonce per request, `strict-dynamic`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. Catatan: `style-src 'unsafe-inline'`, risiko rendah. |
| 4.21 | Header keamanan | Ada | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP |
| 4.22 | Tanpa skrip/font/gambar pihak ketiga | Ada | Semua di-host sendiri (`next/font`) |
| 4.23 | CSRF | Sebagian | Server action Next memeriksa Origin; cookie SameSite=Lax. Route API yang mengubah data wajib cek Origin juga (semua tim). |

### 4.5 Berkas dan PDF (ASVS V5)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.24 | PDF bertanda air nama pengguna + waktu; unduhan tercatat `brief.download` | Belum | Route `/api/laporan/[id]/pdf` masih mengembalikan 501 (R) |
| 4.25 | Browser headless untuk PDF hanya membuka halaman print milik sendiri; permintaan ke host lain diblokir (cegah SSRF) | Belum | R |
| 4.26 | Cek hak akses atas brief sebelum PDF dibuat | Belum | R |

### 4.6 Kriptografi dan rahasia (ASVS V11, V13)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.27 | Algoritma standar | Ada | AES-256-GCM, HMAC-SHA256, SHA-256, argon2id |
| 4.28 | Rotasi kunci terdokumentasi | Sebagian | Jadwal di `runbook-harian.md` §7; skrip enkripsi ulang `totp_secret` belum ada (F) |
| 4.29 | Validasi rahasia di environment | Ada | `@/lib/env` (zod) menolak `SESSION_SECRET` < 32 karakter dan `TOTP_ENC_KEY` yang bukan 32 byte. Validasi terjadi saat pertama dipakai, bukan saat start; tambahkan cek kesehatan setelah deploy (Ops). `COOKIE_SECURE=false` dilarang di produksi (Ops). |

### 4.7 Pelindungan data (ASVS V14)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.30 | Tanpa nama/handle warga di tabel aplikasi | Sebagian | Aturan CONTRACT.md §1; seed sudah bersih. Uji otomatis dan pseudonimisasi pipeline belum (P). |
| 4.31 | Hanya data terbuka ke Claude; teks dibersihkan sebelum TypeSafe | Belum | P |
| 4.32 | Retensi otomatis (staging 7 hari, login_attempts 90 hari, dsb.) | Belum | P + AS |
| 4.33 | Halaman berisi data terbatas tidak di-cache browser/proxy | Sebagian | Semua halaman dirender dinamis per pengguna; pastikan `Cache-Control: no-store` (F) |

### 4.8 Log dan penanganan galat (ASVS V16)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.34 | Audit setiap login, baca sensitif, edit, approve, publish, unduh, perubahan pengguna/peran/pengaturan | Sebagian | `writeAudit`/`auditView` wajib (CONTRACT.md §6). Verifikasi cakupan per halaman (semua tim). |
| 4.35 | Log tahan ubah | Ada | `audit_log` append-only (trigger blokir UPDATE/DELETE/TRUNCATE) + rantai SHA-256; `verifyAuditChain()` |
| 4.36 | Jangkar hash kepala rantai di luar sistem, harian | Belum | Ops + B (`runbook-harian.md` §5) |
| 4.37 | `meta` audit tanpa rahasia atau data warga | Sebagian | Aturan CONTRACT.md §6; tinjau kode (semua tim) |
| 4.38 | Pesan galat ke pengguna tanpa detail teknis; galat pipeline tanpa kunci API | Sebagian | P + semua tim |
| 4.39 | Log server dikirim ke penyimpanan terpusat, retensi 1 tahun | Belum | Ops |

### 4.9 Arsitektur, dependensi, dan konfigurasi (ASVS V13, V15)

| # | Butir | Status | Bagaimana dipenuhi / pemilik |
|---|---|---|---|
| 4.40 | Dependensi minimum, versi terkunci | Ada | `package-lock.json`; dependensi produksi sedikit |
| 4.41 | Pemindaian kerentanan dependensi (`npm audit`, `pip-audit`) di setiap rilis | Belum | Ops |
| 4.42 | Mode produksi tanpa endpoint debug/source map publik | Belum diverifikasi | Ops |
| 4.43 | Akun admin awal (`admin@bakom.test`) diganti/dinonaktifkan di produksi | Belum | Ops + B |
| 4.44 | Pemisahan lingkungan dev/test/prod; data produksi tidak dipakai di dev | Sebagian | `bakom_dev`/`bakom_test` terpisah (F). Prod belum ada. |

## 5. Aplikasi mobile dan sistem penghubung layanan (BSSN 4/2021)

Tidak berlaku. COMINT tidak punya aplikasi mobile dan tidak membuka API ke sistem lain. Bila nanti terhubung ke SPLP atau sistem K/L lain, area ini wajib dinilai.

## 6. Syarat minimum go-live

Usulan ALVA: go-live hanya bila semua butir berikut **Ada**:
1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 3.1, 4.15, 4.16, 4.24, 4.30, 4.31, 4.36, 4.43, serta laporan uji penetrasi tanpa temuan kritis/tinggi yang terbuka (1.7).
