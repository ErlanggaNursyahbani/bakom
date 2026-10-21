# Prosedur Respons Insiden — Bakom COMINT

Untuk: ALVA Ops, tim IT Bakom, PPDP/DPO Bakom, dan pimpinan Kedeputian I.
Status: draf. Kontak dan kanal pelaporan wajib diisi Bakom sebelum go-live.

## 1. Tingkat keparahan

| Tingkat | Definisi | Contoh | Respons awal | Eskalasi |
|---|---|---|---|---|
| **SEV-1 Kritis** | Data terbatas/tertutup atau data pribadi bocor atau diduga kuat bocor; akses admin tanpa hak; integritas sistem diragukan | Rantai audit rusak; akun admin dipakai dari IP asing; dump DB beredar; kunci rahasia bocor | ≤ 15 menit | Langsung ke PIC Bakom, DPO, CSIRT Bakom. Pertimbangkan laporan BSSN. |
| **SEV-2 Tinggi** | Dugaan intrusi; akun pengguna dibobol; brief terbit memuat data salah yang sudah terdistribusi; layanan mati saat produksi brief | Login sukses mencurigakan; pernyataan diatributkan ke pejabat yang salah di brief terbit | ≤ 30 menit | PIC Bakom dan koordinator analis |
| **SEV-3 Sedang** | Gangguan tanpa kebocoran | Satu sumber merah > 4 jam; pelabelan TypeSafe mati | ≤ 2 jam (jam kerja) | Koordinator analis bila brief terdampak |
| **SEV-4 Rendah** | Tidak berdampak ke pengguna | Peringatan dependensi, galat tampilan | Hari kerja berikutnya | — |

Bila ragu, naikkan satu tingkat. Tingkat dapat diturunkan setelah fakta jelas.

## 2. Kontak

| Peran | Nama | Telepon | Email | Cadangan |
|---|---|---|---|---|
| Koordinator insiden ALVA (piket utama) | [ISI] | [ISI] | [ISI] | [ISI] |
| PIC teknis ALVA | [ISI] | [ISI] | [ISI] | [ISI] |
| PIC sistem Bakom (operator) | [ISI] | [ISI] | [ISI] | [ISI] |
| PPDP/DPO Bakom | [ISI] | [ISI] | [ISI] | [ISI] |
| CSIRT Bakom | [ISI; VERIFY apakah Bakom sudah punya CSIRT terdaftar di BSSN] | [ISI] | [ISI] | — |
| BSSN (Gov-CSIRT / pusat kontak siber) | — | [ISI, VERIFY] | [ISI, VERIFY kanal resmi] | — |
| Penyedia hosting | [ISI] | [ISI] | [ISI] | — |
| Humas Bakom (komunikasi publik) | [ISI] | [ISI] | [ISI] | — |

Simpan daftar ini juga di luar sistem (cetak dan di ponsel piket). Bila sistem diretas, sistem tidak bisa dipercaya untuk mencari kontak.

## 3. Alur penanganan

1. **Deteksi dan catat.** Mulai log insiden: waktu deteksi (WIB), siapa yang melapor, gejala. Semua langkah berikutnya dicatat dengan jam.
2. **Tetapkan tingkat** (§1) dan tunjuk satu koordinator.
3. **Amankan bukti dulu** (§5), lalu batasi dampak. Urutan ini penting untuk SEV-1 dan SEV-2.
4. **Batasi dampak**, sesuai kasus:
   - akun dibobol: nonaktifkan akun, `revokeUserSessions(userId)`, reset MFA (`user.mfa_reset`), ganti kata sandi;
   - kunci bocor: rotasi kunci. Rotasi `SESSION_SECRET` memutus semua sesi. Rotasi `TOTP_ENC_KEY` memerlukan enkripsi ulang `totp_secret`;
   - intrusi server: putuskan dari jaringan, **jangan matikan atau instal ulang** sebelum citra disk dibuat;
   - brief salah yang sudah terbit: lihat §7.
5. **Laporkan** sesuai §4.
6. **Pulihkan** dari kondisi yang diketahui bersih. Verifikasi rantai audit dan konfigurasi sebelum layanan dibuka lagi.
7. **Tutup** dengan tinjauan pascainsiden (§8).

## 4. Kewajiban pelaporan

| Kepada | Kapan | Dasar | Catatan |
|---|---|---|---|
| PIC Bakom | SEV-1/2: ≤ 1 jam sejak deteksi. SEV-3: hari yang sama. | Kontrak Bakom–ALVA [ISI pasal] | ALVA sebagai prosesor wajib memberi tahu pengendali |
| CSIRT Bakom dan BSSN | SEV-1, dan SEV-2 yang menyangkut intrusi | Peraturan BSSN tentang manajemen insiden SPBE [VERIFY nomor peraturan dan tenggat] | Bakom yang melapor; ALVA menyiapkan bahan |
| Subjek data dan lembaga PDP | Paling lambat **3×24 jam** sejak kegagalan pelindungan data pribadi diketahui | UU PDP Pasal 46 | Pemberitahuan tertulis. Dalam keadaan tertentu wajib juga memberi tahu masyarakat (Pasal 46 ayat (3)) [VERIFY]. Lembaga PDP: [VERIFY apakah sudah dibentuk dan kanal pelaporannya]. |
| Komdigi | Bila diwajibkan untuk insiden sistem elektronik lingkup publik | PP 71/2019 dan Permenkomdigi 5/2025 [VERIFY] | — |

Yang dihitung 3×24 jam: sejak Bakom mengetahui. ALVA wajib memberi tahu Bakom secepatnya supaya tenggat ini tidak habis di sisi vendor.

### Templat pemberitahuan kegagalan pelindungan data pribadi (UU PDP Pasal 46)

```
Kepada: [nama subjek data / Lembaga PDP]
Dari: Badan Komunikasi Pemerintah RI, selaku Pengendali Data Pribadi
Tanggal: [tanggal, WIB]
Perihal: Pemberitahuan Kegagalan Pelindungan Data Pribadi

1. Data pribadi yang terungkap
   [jenis data, mis. nama dan email pengguna sistem COMINT; jumlah subjek terdampak]

2. Kapan dan bagaimana data terungkap
   [waktu kejadian; waktu diketahui; penyebab singkat yang sudah dipastikan]

3. Upaya penanganan dan pemulihan
   [tindakan yang sudah diambil: penutupan akses, rotasi kredensial, dsb.]
   [tindakan yang disarankan kepada subjek data: mis. ganti kata sandi di layanan lain]

4. Kontak
   PPDP/DPO Bakom: [nama, email, telepon]

[nama pejabat, jabatan, tanda tangan]
```

Isi butir 1–3 mengikuti Pasal 46 ayat (2) UU PDP [VERIFY apakah PP 33/2026 menambah isi wajib].

## 5. Pengamanan bukti

Lakukan **sebelum** perbaikan apa pun. Kerjakan berdua: satu menjalankan, satu mencatat.

1. **Rantai audit.**
   - Jalankan `verifyAuditChain()` dan simpan hasilnya `{ ok, brokenAt, checked }`.
   - Ekspor seluruh `audit_log` beserta `prev_hash` dan `hash` (mis. `COPY audit_log TO …` sebagai CSV) dari akun DB baca-saja.
   - Hitung SHA-256 berkas ekspor dan catat di log insiden.
   - Bandingkan hash kepala di DB dengan jangkar harian di luar sistem (`runbook-harian.md` §5). Bila jangkar kemarin tidak lagi ada di rantai, berarti riwayat ditulis ulang.
   - **Jangan** menonaktifkan trigger `audit_log_no_update` atau memperbaiki baris. Trigger ini memblokir UPDATE, DELETE, dan TRUNCATE.
2. **Basis data.** Ambil snapshot/dump penuh dan hitung hash-nya. Simpan terenkripsi di lokasi Bakom.
3. **Log.** Salin log aplikasi, reverse proxy, sistem operasi, dan akses DB untuk jendela waktu kejadian ditambah 7 hari ke belakang.
4. **Host.** Bila server diduga diretas, buat citra disk dan memori lewat penyedia hosting sebelum dimatikan.
5. **Rahasia.** Catat kunci mana yang mungkin terpapar. Jangan salin nilai kunci ke log insiden.
6. **Lacak penanganan barang bukti.** Setiap berkas: nama, hash, siapa mengambil, jam, lokasi simpan, siapa yang mengakses kemudian.

Klasifikasi berkas bukti: terbatas, atau tertutup bila memuat dump DB.

Keterbatasan yang perlu dipahami: rantai hash membuktikan urutan dan isi entri tidak berubah **relatif terhadap jangkar terakhir di luar sistem**. Pemegang superuser DB tetap bisa menghapus trigger dan menulis ulang rantai. Karena itu aplikasi wajib memakai peran DB yang bukan pemilik tabel (lihat `checklist-keamanan.md`), dan jangkar harian wajib berjalan.

## 6. Komunikasi

- Hanya koordinator insiden yang memberi kabar status. Jadwal: tiap 1 jam untuk SEV-1, tiap 4 jam untuk SEV-2.
- Jangan membahas detail insiden di grup chat umum atau email pribadi.
- Pernyataan ke publik hanya oleh Humas Bakom.

## 7. Insiden integritas konten

Kasus khusus untuk sistem ini: brief terbit memuat angka salah, atribusi pernyataan salah, atau nama warga.

1. Tetapkan SEV-2 bila brief sudah terdistribusi, SEV-3 bila belum.
2. Brief terbit terkunci. Buat versi koreksi lewat alur draf → ditinjau → terbit. Isi `change_note` dengan alasan koreksi.
3. Kirim pemberitahuan koreksi ke semua penerima PDF versi lama. Daftar penerima diambil dari entri `brief.download` di audit log.
4. Bila menyangkut nama warga, perlakukan juga sebagai kegagalan pelindungan data pribadi (§4).
5. Telusuri asal kesalahan dari kolom `provenance` dan entri audit `brief.edit`.

## 8. Tinjauan pascainsiden

Wajib untuk SEV-1 dan SEV-2, dalam 5 hari kerja setelah insiden ditutup. Format tanpa menyalahkan individu.

Isi laporan:

1. Linimasa (WIB): mulai, terdeteksi, dibatasi, dipulihkan, dilaporkan.
2. Dampak: data apa, berapa subjek, berapa lama, siapa penerima.
3. Akar masalah dan faktor pendukung.
4. Apa yang berjalan baik dan apa yang tidak.
5. Tindakan perbaikan, masing-masing dengan pemilik dan tenggat.
6. Pemenuhan kewajiban lapor: kapan dan kepada siapa.

Laporan disimpan bersama berkas bukti. Tindakan perbaikan ditinjau ulang di serah terima piket berikutnya sampai selesai.
