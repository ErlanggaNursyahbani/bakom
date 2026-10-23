# Seed edisi 19 Oktober 2026 (edisi kurasi)

Sumber: paket analisis Daily Brief Bakom **Senin, 19 Oktober 2026** (`analysis-pack-19okt.json`, dari source COMINT v4.5
yang dikirim Reza; disimpan di luar git). Data per **19 Okt 2026, 08.00 WIB**; jendela berita 18 Okt 18.00 – 19 Okt
08.00 WIB. File di folder ini diketik ulang dari paket itu oleh skrip satu kali; tidak ada berkas yang disalin.
Setiap record punya `"source": {"pdf": "analysis-pack-19okt.json", "section": "<bagian paket>"}`.

Memuat folder ini menjadikan 19 Okt **edisi kurasi**: baris `editions` diganti, snapshot isu buatan pipeline
untuk tanggal itu dihapus, dan pipeline tidak menulis tanggal itu lagi (`score.py` hanya menulis edisi miliknya).
Muat hanya folder ini (edisi lain tidak tersentuh):

```
cd web && npm run db:seed -- --only=2026-10-19            # bakom_dev
cd web && npm run db:seed -- --test --only=2026-10-19     # bakom_test
```

## Isi

| Berkas | Record | Dari bagian paket |
|---|---|---|
| `edition.json` | 1 | `as_of`, `bluf` (ringkasan + kalimat sampul), 3 temuan yang disusun dari angka paket, status Siaga |
| `issues.json` | 4 | `viral_meter_isu_19okt` (VM, urutan) + lembar `Viral_Meter` (porsi negatif → `kontra_pct`, pemicu terjadwal), `Topik_Online` / `Medsos_Gabungan` (porsi daring / medsos bila tercetak) |
| `recommendations.json` | 5 | `aksi_bakom_24_72jam`: waktu = teks sebelum titik dua pertama, aktor = isi kurung terakhir; `product=daily`, `kind=arahan_ringkas` (P1) |
| `official_sentiment.json` | 12 | `sentimen_pejabat` (korpus komentar karhutla): `scope=karhutla`, `net_comments`/`n` = 19 Okt; nilai 18 Okt di `note` |
| `series.json` | 15 seri × 2 titik | `viral_delta`: Viral Meter K/L karhutla 18 dan 19 Okt (`vm-kl-karhutla:<k-l>`, seri yang sama dengan seed 20 Okt; nilai 19 Okt yang sudah ada di seed 20 Okt sama persis) |
| `kl_topic_edges.json` | 40 | `sna_edges` → tabel `kl_topic_edges` (migrasi 020): K/L → topik (`weight` = porsi %, 0–100) dan K/L → K/L (`weight` = jumlah berita yang menyebut keduanya); `is_new` = topik bertanda "baru" |

Nama, nama pendek, jenis dan `responsible_kl` isu, serta label/catatan seri, disalin dari seed 20 Okt agar memuat
19 Okt tidak mengubah metadata itu.

## Yang tidak dimuat, dan alasannya

- **Pernyataan (`pernyataan_baru`, no. 120–134)**: ke-15 butir sudah ada di register seed 20 Okt dengan nomor dan isi
  yang sama. Tidak dimuat ulang.
- **`viral_meter_top`**: sama dengan `viral_delta` (nilai 19 Okt); `viral_delta` yang dimuat karena punya 18 Okt.
- **`topics`** (porsi topik karhutla): seed 20 Okt sudah memuat porsi 18–19 Okt pada tanggal 19 Okt
  (`karhutla-porsi-judul:*`, nilainya sama dengan `porsi_1819`). Kolom `porsi` paket tidak menyebut jendelanya, jadi
  tidak dimuat agar tidak bertabrakan dengan titik yang sudah ada.
- **`geo_hotspots`**: skor 0–100 per provinsi dengan catatan analis, tanpa rumus. Peta provinsi COMINT memakai skor
  yang dihitung dari berita (lihat Knowledge Management); skor ini tidak dicampur ke sana.
- **`daily_brief_xlsx_peek`** selain baris yang dipakai di atas: hanya 5 baris pertama tiap lembar (cuplikan), dan
  lembar sampel medsos/TikTok memuat akun warga. Tidak dimuat.

## Catatan

- **Level isu.** Daftar ringkas `viral_meter_isu_19okt` menulis Siaga hanya untuk Demo 20 Oktober dan Waspada untuk tiga
  isu lain, sedangkan lembar `Viral_Meter` menulis "Siaga (L2)" untuk keempatnya. Seed memakai lembar `Viral_Meter`
  karena cocok dengan aturan level Daily Brief dan COMINT (Siaga bila VM > 72 dan porsi negatif ≥ 60%):
  2 Tahun 76,4 / 64,6%, Karhutla 75,6 / 83,3%, IHSG/MSCI 72,6 / 75,9%.
- `vm_prev` kosong: paket tidak memuat VM isu 18 Okt.
- `kontra_pct` = porsi nada negatif dari lembar `Viral_Meter` (basis: berita + sampel medsos bernada).
- Privasi: tidak ada nama atau akun warga. Yang disimpan hanya pejabat, instansi, media, dan akun institusi
  (@bakom.ri, @bnpb_indonesia).
