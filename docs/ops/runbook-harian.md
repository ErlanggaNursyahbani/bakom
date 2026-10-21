# Runbook Operasi Harian — Bakom COMINT

Untuk: ALVA Ops (piket) dan tim IT Bakom. Semua waktu dalam **WIB**. Basis data menyimpan waktu dalam UTC; tambah 7 jam saat membaca langsung dari DB.
Status: pipeline belum dibangun. Jadwal di bawah adalah **usulan** dan wajib disamakan dengan konfigurasi pipeline sebelum go-live.

## 1. Jadwal pipeline (usulan)

| Sumber / tahap | Frekuensi | Jendela | Catatan |
|---|---|---|---|
| Google News RSS + RSS media nasional | tiap 30 menit | 24 jam | Murah, tanpa kuota |
| GDELT | tiap 15 menit | 24 jam | GDELT memperbarui berkas tiap 15 menit |
| X API | tiap 60 menit | 24 jam | Dibatasi kuota paket API; pantau sisa kuota |
| YouTube Data API | tiap 3 jam | 24 jam | Kuota harian per proyek Google; komentar mahal |
| Apify (TikTok, Instagram publik) | 2× sehari: 04.30 dan 16.30 | — | Berbayar per run; jangan diulang tanpa izin PIC |
| Pembersihan + pseudonimisasi | segera setelah tiap pengambilan | — | Wajib selesai sebelum data dikirim ke TypeSafe |
| Pelabelan TypeSafe (Jev) | tiap 30 menit, batch | — | |
| Agregasi + Viral Meter | tiap jam; **potong data edisi 06.00** | — | Mengisi `issue_snapshots`, `series`, `official_sentiment` |
| Penyusunan edisi (`editions.as_of` = 06.00) | 06.00–06.15 | — | |
| Penghapusan data warga mentah > 7 hari | 01.00 | — | Lihat `klasifikasi-data.md` §4 |
| Pencadangan DB terenkripsi | 02.00 | — | Uji pulih bulanan |
| Verifikasi rantai audit + jangkar hash | 02.30 | — | Lihat §5 |

## 2. Linimasa produksi brief

Contoh produk lama mencetak "data per" 07.00–07.30. Usulan linimasa:

| Waktu | Kegiatan | Penanggung jawab |
|---|---|---|
| 05.30 | Piket ALVA membuka `/admin/kesehatan`. Semua sumber hijau? Lanjut. Ada merah? Ikuti §4. | Piket ALVA |
| 06.00 | Potong data edisi. Edisi baru muncul di `/` dan pemilih edisi. | Pipeline |
| 06.00–07.00 | Analis memeriksa isu teratas, pernyataan baru (`is_new`), dan pemicu (`is_trigger`), lalu menyusun brief di `/laporan`. Status: **draf**. | Analis Bakom |
| ≤ 07.00 | Draf selesai, dikirim untuk ditinjau. Status: **ditinjau**. | Analis Bakom |
| 07.00–07.30 | Peninjau menyetujui, meminta perubahan, atau menolak. Dengan 4-mata aktif, peninjau harus orang lain dari penyunting terakhir. | Peninjau Bakom |
| ≤ 07.30 | Brief **terbit**. Versi terkunci. | Peninjau Bakom |
| ≤ 07.45 | PDF bertanda air diunduh dan didistribusikan lewat kanal resmi Bakom [ISI kanal]. Setiap unduhan tercatat (`brief.download`). | Sekretariat Bakom |
| 08.00 | Piket ALVA memeriksa `/admin/log`: ada entri `brief.publish`? Kalau belum, hubungi koordinator analis. | Piket ALVA |

Bila data terlambat lebih dari 07.00, terbitkan brief dengan catatan keterbatasan data di bagian atas. Jangan mengisi angka perkiraan. Kosongkan dengan "Belum ada data" (aturan CONTRACT.md §1).

## 3. Pemeriksaan kesegaran di `/admin/kesehatan`

Halaman ini membaca `source_status` (kapan terakhir berhasil, galat terakhir, jumlah item 24 jam), `pipeline_runs`, dan hasil `verifyAuditChain()`.
Ambang usulan (wajib diterapkan oleh tim admin-system; saat ini halaman masih kerangka):

| Sumber | Kuning bila `last_ok_at` lebih lama dari | Merah bila lebih lama dari | `items_24h` mencurigakan bila |
|---|---|---|---|
| RSS berita | 1 jam | 3 jam | < 50% rata-rata 7 hari |
| GDELT | 45 menit | 2 jam | < 50% rata-rata 7 hari |
| X API | 2 jam | 4 jam | 0 |
| YouTube | 6 jam | 12 jam | 0 |
| Apify TikTok/IG | 14 jam | 26 jam | 0 |
| TypeSafe (pelabelan) | antrean > 2 jam | antrean > 4 jam | — |
| Rantai audit | — | `ok = false` | — |

Pemeriksaan tambahan setiap pagi:

1. `pipeline_runs` terakhir per flow berstatus `ok`. Status `running` lebih dari 2 jam berarti run macet.
2. Edisi hari ini ada dan `as_of` = 06.00 WIB.
3. Jumlah isu di `issue_snapshots` edisi hari ini wajar dibanding kemarin (selisih > 50% perlu dicek).
4. Rantai audit `ok`, dan hash kepala tadi malam cocok dengan jangkar di luar sistem.

## 4. Bila sumber gagal

Langkah umum:

1. Baca `source_status.last_error` dan `pipeline_runs.error` untuk flow terkait.
2. Golongkan penyebab: kredensial/kuota habis, perubahan format sumber, jaringan, atau galat kode.
3. Jalankan ulang flow **satu kali** bila penyebabnya sementara. Jangan mengulang run Apify berbayar tanpa izin PIC ALVA.
4. Bila tidak pulih dalam 30 menit dan menyentuh produksi brief, beri tahu koordinator analis Bakom: sumber mana yang hilang dan bagian brief mana yang terdampak.
5. Catat di log piket: waktu, sumber, penyebab, tindakan.

| Gejala | Kemungkinan penyebab | Tindakan |
|---|---|---|
| HTTP 401/403 dari X, YouTube, Apify, TypeSafe | Kunci API kedaluwarsa atau dicabut | Ganti kunci lewat secret store (2 orang). Jangan tempel kunci di chat atau tiket. |
| HTTP 429 / kuota habis | Batas paket tercapai | Turunkan frekuensi sampai reset kuota. Catat di brief bahwa data medsos terbatas. |
| 0 item tapi run `ok` | Perubahan format atau kueri tidak cocok | Bandingkan sampel respons mentah dengan kemarin. Jangan tandai sumber sehat. |
| TypeSafe tidak merespons | Gangguan layanan luar negeri | Data tetap masuk tanpa label. Viral Meter isu yang terdampak ditandai "Belum ada data", bukan diperkirakan. |
| Apify run gagal | Platform memblokir scraping | Tunggu jadwal berikutnya. Bila gagal 2× berturut-turut, eskalasi ke PIC ALVA. |
| Galat menyebut token/kunci dalam teks | Kebocoran rahasia ke log | Perlakukan sebagai insiden keamanan (`respons-insiden.md`), rotasi kunci. |

## 5. Pemeliharaan rantai audit

1. 02.30: job menjalankan `verifyAuditChain()`. Hasil `{ ok, brokenAt, checked }` tampil di `/admin/kesehatan`.
2. Job yang sama menyimpan **hash kepala** (`hash` baris terakhir `audit_log`) beserta `id` dan waktunya ke lokasi di luar server aplikasi yang dipegang Bakom [ISI: mis. email ke kotak surat IT Bakom atau berkas di server Bakom terpisah]. Tanpa jangkar ini, orang dengan akses superuser DB dapat menulis ulang seluruh rantai tanpa terdeteksi.
3. Bila `ok = false`: **jangan perbaiki data.** Ikuti `respons-insiden.md` §5.

## 6. Piket (on-call)

| Hal | Usulan |
|---|---|
| Jam piket aktif | Setiap hari 05.30–08.30 WIB, termasuk hari libur |
| Di luar jam itu | Siaga lewat telepon, respons ≤ 60 menit untuk SEV-1/SEV-2 |
| Rotasi | Mingguan, minimal 2 orang ALVA (utama + cadangan) |
| Kontak | Lihat `respons-insiden.md` §2 |
| Serah terima | Senin 09.00: catatan piket minggu lalu, insiden terbuka, kuota API tersisa |

Akses piket: akun `admin` pribadi dengan MFA. Tidak ada akun bersama. Akses langsung ke DB produksi hanya untuk investigasi, lewat jalur yang tercatat [ISI: bastion/VPN], dan dicatat di log piket.

## 7. Tugas berkala

| Frekuensi | Tugas |
|---|---|
| Mingguan | Tinjau pengguna aktif (`/admin/pengguna`); nonaktifkan akun yang tidak dipakai 30 hari. Periksa sisa kuota API. |
| Bulanan | Uji pulih cadangan ke DB terpisah. Tinjau entri `settings.update` dan `user.role_change`. Jalankan `npm audit` dan `pip-audit`. |
| Triwulanan | Tinjau daftar sub-prosesor dan ketentuan layanannya. Latihan insiden (tabletop). |
| Tahunan | Rotasi `SESSION_SECRET`, `TOTP_ENC_KEY` (perlu enkripsi ulang `totp_secret`), dan kunci API. Tinjau ulang DPIA dan klasifikasi. |
