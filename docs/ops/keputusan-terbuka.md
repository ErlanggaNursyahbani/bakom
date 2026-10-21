# Keputusan Terbuka untuk Bakom — Bakom COMINT

Daftar keputusan yang hanya bisa diambil Bakom. Setiap butir memuat pilihan, rekomendasi ALVA, dan dampaknya bila tertunda.
Versi: 2026-10-21. Butir 1–4 menahan go-live.

## Ringkasan

| # | Keputusan | Pemutus usulan | Menahan go-live? |
|---|---|---|---|
| 1 | Pengesahan klasifikasi data | Walidata Bakom | Ya |
| 2 | Lokasi hosting | Pimpinan + IT Bakom | Ya |
| 3 | Domain go.id dan pendaftaran PSE | IT Bakom | Ya |
| 4 | Jalur akses jaringan (JIP/VPN) | IT Bakom | Ya |
| 5 | Kebijakan pemakaian LLM | Pimpinan + DPO | Ya, untuk fitur LLM |
| 6 | Pemrosesan data di luar negeri (Apify, TypeSafe, kueri sumber) | Pimpinan + DPO | Ya, untuk sumber medsos |
| 7 | Jalur uji penetrasi/audit | IT Bakom | Ya |
| 8 | SSO atau akun lokal | IT Bakom | Tidak |
| 9 | Aturan retensi | Walidata + arsiparis | Tidak, tapi wajib sebelum 3 bulan operasi |
| 10 | Definisi resmi tunggal Viral Meter | Deputi I | Tidak, tapi menentukan kredibilitas angka |
| 11 | Aktivasi 4-mata pada brief | Deputi I | Ya (rekomendasi ALVA) |
| 12 | PPDP/DPO dan kontak insiden | Pimpinan Bakom | Ya |

---

## 1. Pengesahan klasifikasi data

Dasar: Permenkomdigi 5/2025 Pasal 64 [VERIFY].
Pilihan:
- A. Sahkan usulan di `klasifikasi-data.md` apa adanya.
- B. Sahkan dengan perubahan per tabel.
- C. Tetapkan seluruh sistem sebagai satu kelas (mis. semua terbatas).

Rekomendasi ALVA: **B**, dengan prinsip "data publik mentah terbuka, penilaian Bakom terbatas". Opsi C lebih sederhana, tapi melarang pengiriman judul berita ke layanan pelabelan, sehingga pelabelan sentimen tidak bisa berjalan.
Juga perlu diputuskan: penanda tercetak di brief diseragamkan ke "TERBUKA / TERBATAS / TERTUTUP".

## 2. Lokasi hosting

Dasar: data diklasifikasikan wajib di NKRI (Pasal 87); cloud wajib cloud pemerintah atau penyedia terdaftar Komdigi (Pasal 96–97) [VERIFY; daftar penyedia terdaftar mungkin belum terbit].
Pilihan:
- A. Pusat Data Nasional / PDNS yang dikelola Komdigi.
- B. Server milik Bakom (on-premise).
- C. Cloud swasta di region Indonesia yang terdaftar di Komdigi.
- D. Cloud swasta di region Indonesia, belum terdaftar (sementara).

Rekomendasi ALVA: **A bila kapasitas dan jadwalnya tersedia, C bila tidak.** Pilihan D hanya untuk uji coba tanpa data produksi. Apa pun pilihannya, wajib ada cadangan terenkripsi di lokasi kedua di NKRI. Insiden PDNS 2024 menunjukkan cadangan terpisah tidak boleh dianggap opsional.
Butuh dari Bakom: nama host, kontak teknis, dan ketentuan akses ALVA ke server.

## 3. Domain go.id dan pendaftaran PSE

Dasar: PP 71/2019 tentang kewajiban pendaftaran penyelenggara sistem elektronik [VERIFY pasal untuk lingkup publik]; ketentuan nama domain instansi [VERIFY].
Pilihan:
- A. Subdomain go.id Bakom (mis. `comint.<domain-bakom>.go.id`).
- B. Domain lain milik vendor.

Rekomendasi ALVA: **A**. Domain vendor membuat sistem pemerintah tampak dikelola pihak swasta dan menyulitkan serah terima. Pendaftaran PSE diurus Bakom sebagai penyelenggara.

## 4. Jalur akses jaringan

Dasar: data terbatas dikirim melalui jaringan intra pemerintah (Pasal 91 ayat (2)) [VERIFY apakah berlaku untuk akses pengguna ke aplikasi web].
Pilihan:
- A. Hanya lewat Jaringan Intra Pemerintah (JIP).
- B. VPN Bakom, lalu aplikasi hanya menerima IP VPN.
- C. Internet publik dengan TLS + MFA + allowlist IP kantor.
- D. Internet publik dengan TLS + MFA saja.

Rekomendasi ALVA: **B** sebagai awal (cepat, bisa dipakai pimpinan di luar kantor), pindah ke A bila JIP tersedia di lokasi pengguna. D tidak kami sarankan untuk data terbatas. Pejabat yang membaca brief di ponsel tetap bisa memakai PDF yang didistribusikan, bukan login langsung.

## 5. Kebijakan pemakaian LLM (Claude)

Konteks: Claude diproses di luar negeri. Usulan klasifikasi menempatkan hampir semua hasil analisis sebagai terbatas.
Pilihan:
- A. Tidak memakai LLM sama sekali.
- B. Claude hanya untuk data terbuka: meringkas dan mengelompokkan berita publik. Tidak untuk draf brief.
- C. B ditambah draf brief dengan pengecualian tertulis dari pimpinan dan DPO.
- D. LLM yang dijalankan di host NKRI untuk tugas yang menyentuh data terbatas.

Rekomendasi ALVA: **B sekarang, nilai D untuk tahap berikut.** Semua keluaran LLM wajib ditinjau analis sebelum masuk brief, dan sistem tidak boleh menampilkan angka atau kutipan yang dibuat LLM tanpa sumber (`provenance`). Bakom perlu menyetujui kebijakan ini secara tertulis.

## 6. Pemrosesan data di luar negeri

Konteks: Apify (Ceko) mengambil unggahan TikTok/IG yang berisi handle warga. TypeSafe API (luar negeri [VERIFY lokasi]) menerima teks yang sudah dibersihkan. Kueri kata kunci ke X, Google, dan Apify mengungkap daftar pantau Bakom. UU PDP Pasal 56 mengatur transfer [VERIFY syarat; PP 33/2026 berlaku 16 Jan 2027].
Pilihan:
- A. Tetap pakai Apify dan TypeSafe dengan kontrak pelindungan data, pseudonimisasi, dan retensi minimum.
- B. Ganti pelabelan TypeSafe dengan model yang berjalan di NKRI; Apify tetap.
- C. Hentikan TikTok/IG; hanya API resmi (X, YouTube) dan berita.
- D. Cari penyedia data medsos berbadan hukum dan berinfrastruktur di Indonesia.

Rekomendasi ALVA: **A untuk peluncuran, dengan rencana B sebelum PP 33/2026 berlaku.** Daftar kata kunci diusulkan terbatas, tapi Bakom perlu menerima secara tertulis bahwa kueri ini terkirim ke penyedia luar negeri. Pengambilan data lewat scraping juga berisiko melanggar ketentuan layanan platform; Bakom perlu menerima risiko itu atau memilih C.

## 7. Jalur uji penetrasi dan audit

Dasar: Peraturan BSSN 8/2024 tentang audit keamanan SPBE [VERIFY].
Pilihan:
- A. Uji keamanan oleh BSSN.
- B. Lembaga audit pihak ketiga yang diakui BSSN [VERIFY mekanisme akreditasi].
- C. Uji internal ALVA saja.

Rekomendasi ALVA: **A atau B sebelum go-live, ditambah C di setiap rilis besar.** Uji oleh vendor sendiri tidak independen dan tidak cukup sebagai bukti audit. Jadwalkan segera karena antrean BSSN bisa panjang.

## 8. SSO atau akun lokal

Pilihan:
- A. Akun lokal + TOTP (sudah dibangun).
- B. SSO Bakom/instansi (OIDC/SAML), MFA dari penyedia identitas.
- C. A sekarang, B kemudian.

Rekomendasi ALVA: **C**. Akun lokal sudah memenuhi baseline (argon2id, MFA wajib, throttling). SSO memudahkan pencabutan akses saat pegawai pindah, jadi layak dipasang bila Bakom punya penyedia identitas. Butuh dari Bakom: apakah ada IdP, dan protokolnya.

## 9. Aturan retensi

Usulan ALVA ada di `klasifikasi-data.md` §4: data warga mentah ≤ 7 hari, artikel 2 tahun, edisi dan brief terbit 5 tahun lalu arsip, audit log ≥ 2 tahun.
Pilihan: sahkan usulan, atau sesuaikan dengan Jadwal Retensi Arsip (JRA) Bakom [VERIFY JRA dan UU 43/2009 tentang Kearsipan].
Rekomendasi ALVA: sahkan angka 7 hari untuk data warga **sekarang** karena itu mitigasi utama di DPIA. Angka lain boleh menyusul setelah arsiparis Bakom meninjau.

## 10. Definisi resmi tunggal Viral Meter

Konteks: produk lama memakai basis berbeda untuk angka "% kontra": berita+medsos untuk sebagian isu, tabel agenda untuk isu lain, komentar medsos untuk MBG. PDF edisi 20 Okt juga mencetak 41% dan 40% untuk isu yang sama. Ambang saat ini: tier emas ≥ 55, merah ≥ 72; Siaga bila VM ≥ 72 dan kontra ≥ 60, atau VM ≥ 60 dan kontra ≥ 50. Level Krisis hanya ditetapkan manual.
Pilihan:
- A. Satu rumus dan satu basis data untuk semua isu, didokumentasikan dan berversi.
- B. Rumus per jenis isu, dengan label basis yang selalu tampil di samping angka.
- C. Pertahankan praktik lama.

Rekomendasi ALVA: **A**. Rumus disahkan Deputi I, disimpan di pengaturan `viral_meter` (sudah berversi dan tercatat di audit), dan diterbitkan sebagai catatan metodologi di setiap brief. Selama belum disahkan, angka yang basisnya berbeda wajib diberi label basis.

## 11. Aktivasi 4-mata pada brief

Konteks: fitur sudah ada (penyetuju harus berbeda dari penyunting terakhir), tetapi nilai bawaannya **nonaktif**.
Rekomendasi ALVA: **aktifkan sebelum go-live.** Brief terbit dibaca pimpinan K/L. Satu orang yang menulis dan menerbitkan sendiri adalah risiko integritas terbesar di sistem ini. Konsekuensinya: selalu harus ada minimal dua orang berwenang yang siaga pada 07.00–07.30.

## 12. PPDP/DPO dan kontak insiden

Dasar: UU PDP Pasal 53 tentang pejabat pelindungan data pribadi [VERIFY]; tenggat notifikasi 3×24 jam (Pasal 46).
Rekomendasi ALVA: tunjuk DPO dan isi tabel kontak di `respons-insiden.md` §2 sebelum go-live. Tanpa itu, tenggat 3×24 jam hampir pasti terlewat saat insiden terjadi di luar jam kerja.
