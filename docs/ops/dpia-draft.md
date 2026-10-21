# Draf Penilaian Dampak Pelindungan Data Pribadi (DPIA) — Bakom COMINT

Status: **draf kerja ALVA untuk Bakom.** Bukan pendapat hukum. Bakom sebagai Pengendali Data Pribadi wajib meninjau, melengkapi, dan mengesahkannya, sebaiknya bersama Pejabat Pelindungan Data Pribadi (PPDP/DPO) dan biro hukum.
Versi: 2026-10-21.

## 1. Dasar kewajiban

- UU 27/2022 tentang Pelindungan Data Pribadi (UU PDP) Pasal 34: Pengendali wajib melakukan penilaian dampak bila pemrosesan berisiko tinggi. Daftar risiko tinggi mencakup pemantauan, evaluasi, atau penskoran yang sistematis, pemrosesan skala besar, dan pemakaian teknologi baru [VERIFY rincian ayat (2)].
- COMINT melakukan **pemantauan sistematis atas ruang publik** dan **penskoran pejabat** (net sentimen, alignment). Karena itu DPIA kami anggap wajib.
- PP 33/2026 (pelaksanaan UU PDP, berlaku 16 Januari 2027) mengatur lebih rinci DPIA, PPDP, dan transfer ke luar negeri [VERIFY isi pasal, format DPIA yang diwajibkan, dan tanggal berlaku].

## 2. Para pihak

| Peran | Pihak | Catatan |
|---|---|---|
| Pengendali Data Pribadi | Bakom RI (Kedeputian I — Monitoring & Narasi) | Menentukan tujuan dan cara pemrosesan; operator sistem |
| Prosesor | ALVA Digital (Indonesia) | Membangun dan mengoperasikan sistem atas perintah tertulis Bakom. Perlu perjanjian pemrosesan data (DPA). |
| Sub-prosesor | Lihat §6 | Perlu persetujuan tertulis Bakom untuk setiap sub-prosesor [VERIFY kewajiban persetujuan di UU PDP Pasal 51] |
| PPDP/DPO | [ISI: nama pejabat Bakom] | Belum ditunjuk menurut informasi kami. UU PDP Pasal 53 [VERIFY]. |

## 3. Deskripsi pemrosesan

Alur data:

1. **Pengumpulan.** Pipeline mengambil berita dari Google News RSS, RSS media nasional, dan GDELT. Pipeline juga mengambil unggahan publik dari X API, YouTube Data API, serta TikTok dan Instagram lewat Apify.
2. **Pseudonimisasi saat masuk.** Handle dan ID akun warga diganti dengan HMAC berkunci rahasia. @mention, nomor telepon, dan email di dalam teks dihapus. Akun media, institusi, dan pejabat (daftar putih) tetap disebut namanya.
3. **Pelabelan.** Teks yang sudah dibersihkan dikirim ke TypeSafe API (pelabelan Jev: sentimen, stance, topik). Ringkasan berita publik dapat dibuat dengan Claude, khusus data terbuka.
4. **Agregasi.** Unggahan warga dijadikan angka: volume, % pro/kontra, Viral Meter per isu, net sentimen per pejabat. Unggahan individual tidak masuk tabel aplikasi.
5. **Analisis dan penyuntingan.** Analis Bakom menilai pernyataan pejabat (sejalan / perlu diselaraskan / menekan / netral) dan menyusun brief.
6. **Distribusi.** Brief melewati alur draf → ditinjau → terbit. PDF bertanda air dibagikan ke pimpinan Bakom dan pimpinan K/L.
7. **Penghapusan.** Data warga mentah dihapus maksimal 7 hari setelah diambil (usulan, lihat `klasifikasi-data.md` §4).

Skala perkiraan: puluhan ribu unggahan per hari [ISI setelah pipeline berjalan], sekitar 20 pengguna internal [ISI].

## 4. Tujuan

1. Memberi pimpinan Bakom gambaran harian isu publik yang menyangkut kebijakan pemerintah.
2. Memetakan pernyataan pejabat publik agar komunikasi pemerintah selaras.
3. Mengukur persepsi publik terhadap program prioritas secara agregat.
4. Menyusun rekomendasi komunikasi untuk K/L.

Yang **bukan** tujuan dan dilarang: memprofilkan warga secara individual, melacak akun warga tertentu, menindak atau melaporkan warga karena pendapatnya, dan menggunakan data untuk keperluan penegakan hukum. Larangan ini perlu dituangkan dalam SOP Bakom.

## 5. Subjek data dan kategori data

| Subjek | Data yang diproses | Disimpan di aplikasi? | Risiko utama |
|---|---|---|---|
| Pejabat publik | nama, jabatan, instansi, pernyataan publik, URL sumber, label alignment, net sentimen | Ya (`officials`, `statements`, `official_sentiment`) | Penilaian bersifat politis. Bila bocor, dapat dipakai untuk menyerang atau mempermalukan pejabat. Salah atribusi pernyataan merugikan reputasi. |
| Jurnalis dan media | nama media, judul, cuplikan berita; nama jurnalis dapat muncul di teks | Ya (`articles`, `outlet_stats`); tidak ada kolom nama penulis | Skor media dapat dibaca sebagai daftar "media kritis". |
| Warga dalam unggahan publik | handle, teks, waktu, interaksi; kemungkinan opini politik, data anak, data kesehatan dalam teks | **Tidak.** Hanya di staging ≤ 7 hari, sudah dipseudonimkan | Persepsi pengawasan negara terhadap warga (efek gentar). Data anak di TikTok/IG adalah data pribadi spesifik (UU PDP Pasal 4) [VERIFY]. |
| Orang yang disebut dalam berita (korban, tersangka, saksi) | nama dalam judul/cuplikan | Mungkin, di `articles.title/snippet` | Catatan kejahatan termasuk data spesifik. Seed sudah menghapus nama siswi, guru, yayasan, dan korporasi terkait. |
| Pengguna sistem (staf Bakom, ALVA Ops) | email, nama, peran, IP, user agent, jejak audit setiap aksi dan halaman sensitif yang dibuka | Ya (`users`, `sessions`, `audit_log`) | Pemantauan kerja pegawai; kebocoran kredensial. |

## 6. Sub-prosesor dan transfer ke luar negeri

| Pihak | Peran | Lokasi | Data yang dikirim dari sistem | Data yang diterima | Transfer data pribadi keluar NKRI? |
|---|---|---|---|---|---|
| ALVA Digital | Prosesor | Indonesia | Seluruh data (operasional) | — | Tidak |
| Penyedia hosting | Sub-prosesor | NKRI, belum ditetapkan (`keputusan-terbuka.md` butir 2) | Seluruh data | — | Tidak, wajib di NKRI |
| Apify Technologies | Sub-prosesor (pengambil data) | Republik Ceko; infrastruktur cloud [VERIFY region] | Daftar akun/tagar/kata kunci yang dipantau | Unggahan publik TikTok/IG termasuk handle warga | **Ya.** Data warga diproses Apify di luar negeri sebelum tiba di sistem. |
| TypeSafe API (pelabelan Jev) | Sub-prosesor | Luar negeri [VERIFY negara dan region] | Teks unggahan dan berita yang sudah dibersihkan | Label sentimen/stance/topik | **Ya**, sisa data pribadi dalam teks (nama yang tidak terdeteksi). Risiko dikurangi oleh pembersihan. |
| Anthropic (Claude) | Sub-prosesor | Amerika Serikat [VERIFY region pemrosesan] | Hanya data terbuka: judul, cuplikan, URL berita | Ringkasan/pengelompokan | Seharusnya tidak. Nama orang dalam berita tetap ikut terkirim. Periksa ketentuan retensi dan larangan pelatihan model di kontrak API [VERIFY]. |
| X Corp (X API) | Sumber data, bukan prosesor | Amerika Serikat | Kueri kata kunci | Unggahan publik | Tidak ada data pribadi yang dikirim; kueri mengungkap minat pantau Bakom |
| Google (YouTube Data API, Google News RSS) | Sumber data | Amerika Serikat | Kueri kata kunci | Video/komentar publik, berita | Sama seperti di atas |
| GDELT Project | Sumber data terbuka | Amerika Serikat | Tidak ada (unduhan berkas publik) | Metadata berita | Tidak |

Dasar transfer: UU PDP Pasal 56 membolehkan transfer bila negara tujuan punya pelindungan setara atau lebih tinggi, atau ada pelindungan yang memadai dan mengikat, atau ada persetujuan subjek [VERIFY urutan dan syarat]. Persetujuan warga tidak realistis. Jadi Bakom perlu:

1. kontrak dengan setiap sub-prosesor yang memuat klausul pelindungan data, larangan pelatihan model, retensi minimum, dan notifikasi insiden;
2. penilaian transfer per negara tujuan sesuai PP 33/2026 [VERIFY format];
3. keputusan apakah Apify dan TypeSafe tetap dipakai, atau diganti dengan pemrosesan di NKRI (`keputusan-terbuka.md` butir 6).

## 7. Dasar hukum pemrosesan

Usulan: UU PDP Pasal 20 ayat (2) huruf e, yaitu pelaksanaan tugas untuk kepentingan umum atau pelaksanaan kewenangan Pengendali berdasarkan peraturan perundang-undangan [VERIFY].
Syarat: tugas pemantauan dan narasi harus tertulis dalam peraturan pembentukan Bakom dan tugas fungsi Kedeputian I [VERIFY: sebutkan Perpres dan pasalnya]. Bila tugas itu tidak eksplisit, dasar hukum ini lemah, dan biro hukum perlu menilai dasar lain.

Untuk data pengguna sistem: pelaksanaan kewenangan dan kewajiban hukum keamanan SPBE [VERIFY].

## 8. Risiko dan mitigasi

Skala: K = kemungkinan, D = dampak (R rendah, S sedang, T tinggi).

| # | Risiko | K | D | Mitigasi (status) | Risiko sisa |
|---|---|---|---|---|---|
| R1 | Kebocoran data terbatas (penilaian pejabat, rekomendasi) karena akun dibobol | S | T | MFA TOTP wajib, argon2id, pembatasan login, sesi 30 mnt idle / 12 jam absolut, rotasi sesi (ada). Akses jaringan terbatas JIP/VPN (belum, butir 4). | S |
| R2 | Kebocoran lewat PDF yang diteruskan | T | S | Tanda air nama pengguna + waktu, unduhan tercatat di audit (ada di desain; verifikasi di kode laporan). Larangan meneruskan dalam SOP (belum). | S |
| R3 | Handle warga tersimpan atau tampil | S | T | Larangan di CONTRACT.md; pseudonimisasi saat masuk; tidak ada tabel unggahan individual (desain). Uji otomatis yang menolak handle non-daftar-putih di tabel aplikasi (belum; pemilik: pipeline). | R |
| R4 | Profiling warga individual oleh pengguna | R | T | Data individual tidak tersedia di aplikasi. Larangan tertulis di SOP (belum). | R |
| R5 | Data warga diproses di luar negeri (Apify, TypeSafe) | T (pasti terjadi) | S | Pembersihan sebelum TypeSafe; kontrak; retensi minimum di sisi penyedia (belum) | S, perlu keputusan Bakom |
| R6 | Data terbatas terkirim ke Claude | S | S | Kebijakan "Claude hanya data terbuka"; pipeline hanya mengirim kolom judul/cuplikan/URL (belum dibangun; wajib diuji) | R |
| R7 | Salah atribusi pernyataan atau angka di brief terbit | S | T | `provenance` per record, alur 4-mata (`four_eyes`, **aktif secara default** sejak migrasi 003; penulis versi mana pun dan pengaju tidak boleh menyetujui), brief terbit terkunci dan berversi. Admin masih bisa mematikannya di /admin/pengaturan (tercatat di log audit). | S |
| R8 | Data anak atau data kesehatan dalam unggahan | S | S | Tidak disimpan per individu; parafrase komentar dilarang memuat identitas | R |
| R9 | Penyalahgunaan oleh admin (baca jejak audit, ubah data) | R | T | Audit log append-only dengan rantai hash; peran DB terpisah (belum); jangkar hash harian di luar sistem (belum) | S |
| R10 | Host atau cadangan di luar NKRI | R | T | Host wajib ditetapkan Bakom (butir 2) | R setelah ditetapkan |
| R11 | Efek gentar dan reputasi: publik menganggap pemerintah mengawasi warga | S | T | Hanya agregat; publikasi pernyataan kebijakan privasi oleh Bakom [usulan]; tidak memantau akun warga tertentu | S |

## 9. Hak subjek data

| Hak (UU PDP Pasal 5–13 [VERIFY]) | Cara menangani |
|---|---|
| Informasi tentang pemrosesan | Bakom menerbitkan pemberitahuan privasi di situs resmi [usulan]. |
| Akses, pembetulan | Pejabat: koreksi pernyataan atau atribusi lewat analis, tercatat sebagai versi baru dan entri audit. Warga: sistem tidak menyimpan handle; jawab bahwa data tidak dapat dikaitkan dengan individu, setelah memeriksa staging ≤ 7 hari. |
| Penghapusan, keberatan | Sama seperti di atas. Untuk pejabat publik, pengecualian kepentingan umum mungkin berlaku (UU PDP Pasal 15) [VERIFY]. |
| Tenggat | UU PDP menetapkan tenggat 3×24 jam untuk beberapa jenis permintaan [VERIFY pasal dan cakupan]. Saluran: PPID/DPO Bakom [ISI kontak]. ALVA membantu dalam 1×24 jam setelah diminta. |

## 10. Langkah sebelum go-live

1. Bakom menunjuk PPDP/DPO dan mengesahkan DPIA ini.
2. Tanda tangan DPA Bakom–ALVA dan kontrak sub-prosesor (§6).
3. Pengesahan klasifikasi data (`klasifikasi-data.md`).
4. Bangun dan uji pseudonimisasi serta penghapusan 7 hari di pipeline.
5. ~~Aktifkan 4-mata.~~ Selesai: aktif secara default. Pastikan tetap aktif saat go-live.
6. Tinjau ulang DPIA setiap 12 bulan, saat ada sumber atau sub-prosesor baru, dan sebelum 16 Januari 2027 untuk menyesuaikan dengan PP 33/2026 [VERIFY].
