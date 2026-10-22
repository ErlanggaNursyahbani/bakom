# Keputusan Sumber Data (Feeder) Bakom COMINT: Opsi, Pros/Cons, Rekomendasi

Disusun 22 Oktober 2026 untuk ALVA (vendor). Kurs yang dipakai Rp18.043/US$. Harga belum termasuk PPN. **UNVERIFIED** berarti angka belum dicek di sumber primer. Kalau laporan riset dan fact-check berbeda, yang dipakai adalah fact-check. Volume dasar: berita sekitar 90 ribu artikel/bulan, media sosial 20–100 ribu item/hari (0,6–3 juta/bulan), dan sekitar 30 isu yang dipantau.

---

## 1. Ringkasan rekomendasi

1. **Target yang disarankan adalah Paket B (Standar). Bulan pertama mulai dari Paket A**, lalu naik ke B setelah izin API dan posisi hukum jelas.
2. **Berita:** RSS penerbit dan crawler milik sendiri yang berjalan di Indonesia jadi tulang punggung. NewsAPI.ai dipakai sebagai pelengkap murah (sekitar Rp1,6–2,9 jt/bln). **Google News RSS dihentikan** karena ToS-nya melarang pemakaian selain feed reader pribadi.
3. **X:** pakai API resmi pay-per-use (US$0,005 per post). Hanya jalur ini yang bisa dipertanggungjawabkan saat audit pemerintah. Biayanya sekitar Rp27–81 jt/bln untuk 300–900 ribu post.
4. **Instagram/Facebook/Threads:** pakai API resmi dulu, gratis tetapi terbatas. Scraping publik tanpa login (Bright Data) hanya dipakai untuk celah yang tidak bisa ditutup API.
5. **TikTok:** Bakom tidak punya jalur resmi. Vendor pihak ketiga (EnsembleData) jadi wajib, dan risiko ToS-nya harus diterima secara sadar oleh Bakom.
6. **YouTube:** pakai API resmi. Kuota `search.list` sekarang hanya **100 panggilan/hari**, jadi permohonan tambahan kuota harus diajukan segera.
7. **Risiko terbesar ada di residensi data, bukan di sumber data.** Pelabelan oleh TypeSafe Jev di luar negeri dan cloud yang belum terdaftar di Komdigi tidak sejalan dengan Permenkomdigi 5/2025.
8. Suite lokal (NoLimit, Drone Emprit, Binokular) disimpan untuk Paket C, terutama kalau Bakom butuh media cetak dan TV.

---

## 2. Kriteria penilaian

Skor 1–5 di setiap tabel adalah penilaian kami dengan bobot berikut:

| Kriteria | Bobot | Yang dinilai |
|---|---|---|
| Risiko legal/ToS, UU PDP, residensi data | 25% | Jalur resmi atau scraping; data diproses di mana |
| Cakupan Indonesia | 20% | Jumlah outlet/akun Indonesia; Bahasa Indonesia dan slang |
| Real-time | 10% | Latensi untuk alert |
| Kelengkapan data | 10% | Teks penuh, komentar, metrik engagement |
| Biaya | 10% | Biaya per bulan pada volume kita |
| Risiko blokir | 10% | Akun/IP diblokir, perubahan API |
| Historis | 5% | Kemampuan backfill |
| Effort integrasi | 5% | Hari kerja dan perawatan |
| Lock-in | 5% | Kontrak, format data, mudah tidaknya pindah vendor |

---

## 3. Per kategori

### 3.1 Berita online

Dewan Pers mencatat 988 media siber terverifikasi (data April 2025). Artinya 24 outlet yang kita pantau sekarang baru sekitar 2–3% dari jumlah itu.

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| RSS penerbit langsung | Resmi (feed publik) | 24 outlet sekarang, bisa diperluas ke ~150 | 1–5 menit | ~2 hari (news sitemap) | Compute saja, Rp3–8 jt (UNVERIFIED) | Rendah (UU 28/2014 Ps. 43c) | Sudah jalan; +5 hari untuk ~150 outlet | 5 |
| Crawler sendiri (Scrapy + Trafilatura) | Scraping halaman publik | 200–300 outlet, termasuk media daerah | 5–15 menit | Sejauh sitemap tersedia | Compute saja | Rendah–sedang (menyimpan teks penuh >3×24 jam masuk area abu-abu) | 10–15 hari, lalu 3–4 jam/minggu | 4 |
| NewsAPI.ai | API berlisensi | 150 ribu+ outlet global; jumlah outlet Indonesia UNVERIFIED | Menit (UNVERIFIED) | Sampai 2014 (5 token per tahun ke belakang) | US$90–160 ≈ Rp1,6–2,9 jt | Rendah; kata kunci isu terkirim ke luar negeri | 2–3 hari (perkiraan) | 4 |
| GDELT GKG lewat BigQuery | Open data | Condong ke outlet besar | ~15 menit | Panjang | US$6,25/TiB, 1 TiB pertama gratis; volume scan UNVERIFIED | Rendah | 2–3 hari (perkiraan) | 3 |
| GDELT DOC 2.0 | Open data, tanpa SLA | Cakupan Indonesia tipis dan belum diukur | ~15 menit | 3 bulan bergulir, maks. 250 hasil | Rp0 | Rendah | 1 hari | 2 |
| Google News RSS | Dilarang ToS | Luas | 15–30 menit | Beberapa hari | Rp0 | **Tinggi** ("Any other use … expressly prohibited") | Sudah jalan | 1 |

**Catatan GDELT (dikonfirmasi langsung dari respons GDELT hari ini):** batasnya "one request every 5 seconds". Permintaan pertama kami langsung kena throttle. Kemungkinan batas berlaku per IP, atau pipeline yang ada memakai IP keluar yang sama. Itu yang menyebabkan 429 sekarang.

**RSS penerbit**
- Pros: data tetap di Indonesia; gratis; latensi paling rendah; daftar outlet kita yang atur (terverifikasi Dewan Pers, media daerah).
- Cons: banyak media daerah tidak punya RSS; feed bisa rusak diam-diam saat situs didesain ulang; teks berbayar (paywall) tidak didapat.

**Crawler sendiri**
- Pros: cakupan Indonesia paling luas dengan biaya paling kecil; teks penuh tersedia untuk NLP dan register pernyataan; tanpa lock-in.
- Cons: perawatan engineering paling berat; sebagian situs memblokir (Cloudflare); retensi teks penuh lewat 3×24 jam belum jelas dasar hukumnya.

**NewsAPI.ai**
- Pros: murah; arsip sampai 2014 untuk backfill; ada SLA komersial; event clustering.
- Cons: cakupan Indonesia belum diukur; daftar kata kunci isu Bakom ikut terkirim ke luar negeri; ada biaya lebih (US$0,015/token) kalau opsi "block at cap" dimatikan.

**Pilihan:** RSS + crawler sendiri sebagai inti, NewsAPI.ai sebagai pelengkap, GDELT lewat satu antrean 1 permintaan per 5 detik. Google News RSS dihentikan.

### 3.2 X (Twitter)

Ad reach X di Indonesia 22,9 juta (8,0% populasi). Jumlahnya kecil, tetapi X tempat politisi, jurnalis dan jaringan buzzer bicara.

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| X API pay-per-use | Resmi | Semua post publik (`lang:in` + kata kunci) | Filtered stream ~4–5 detik P99 | Full-archive sejak 2006, maks. 500 hasil/permintaan | 300–900 ribu post: US$1.500–4.500 ≈ **Rp27–81 jt**, ditambah counts | Rendah untuk ToS, tetapi ada klausul *surveillance* | 3–5 hari | 4 |
| twitterapi.io | Pihak ketiga, tidak terafiliasi X | Post publik | Polling; harga stream tidak dipublikasikan | Ada | 900 ribu × US$0,15/1k = US$135 ≈ Rp2,4 jt | **Tinggi** (di luar ToS X, sulit dibela saat audit) | 2–3 hari | 2 |
| Suite berlisensi (Brandwatch, Sprinklr) | Lisensi | Firehose lewat vendor | Ya | Ya | Quote saja | Teks X tidak diserahkan (Brandwatch); server di luar negeri | 5–10 hari | 2 |
| Enterprise/firehose | Kontrak resmi | Penuh | Paling cepat | Penuh | ≈US$42 ribu ≈ Rp758 jt untuk 50 juta post (angka 2023, UNVERIFIED) | Rendah | 10–20 hari | 1 |

**Fakta penting (docs.x.com):**
- Batas 3 juta post read per siklus tagihan. Tidak ada free tier, hanya kredit promo US$20.
- Counts (recent) US$0,005 per permintaan; counts full-archive US$0,010.
- Dedup 24 jam UTC hanya "soft guarantee".
- Filtered stream: 1 koneksi, 1.000 rule, 1.024 karakter, operator dasar saja. Angka 250 post/detik UNVERIFIED.
- Belum jelas apakah data author ditagih sebagai User read US$0,010 (UNVERIFIED). Kalau ya, biaya bisa naik sampai ~3 kali.
- Kebijakan restricted use melarang *surveillance* oleh entitas apa pun, pemantauan/alert unjuk rasa, penentuan afiliasi politik, dan pelacakan serikat atau aktivis. **Tidak ada pengecualian untuk pemerintah.**

**X API pay-per-use**
- Pros: legal dan berbasis kontrak, bisa dibela saat audit; stream real-time untuk alert; backfill full-archive; field lengkap; tidak ada risiko blokir.
- Cons: 25–33 kali lebih mahal per post daripada pihak ketiga; batas keras 3 juta/bulan; harga X sudah beberapa kali berubah; klausul *surveillance* memberi X alasan mencabut akses.

**twitterapi.io**
- Pros: sangat murah; cepat diintegrasikan.
- Cons: tidak resmi; tetap tunduk pada larangan *surveillance*; layanan bisa hilang kapan saja; tidak layak dijadikan sumber utama sistem pemerintah.

**Pilihan:** X API pay-per-use. Pakai filtered stream untuk alert dan counts untuk Viral Meter. Use case dibatasi ke analitik isu agregat, tanpa profil warga perorangan.

### 3.3 Instagram, Facebook, Threads

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| Instagram Graph API | Resmi | Akun milik Bakom (komentar real-time); akun profesional lain lewat Business Discovery (metrik saja, tanpa teks komentar); 30 hashtag per 7 hari, `recent_media` hanya 24 jam | Webhook untuk akun sendiri | Akun sendiri penuh; hashtag 24 jam | Rp0 | Rendah | 5–8 hari + App Review 2–6 minggu (UNVERIFIED) | 4 |
| Threads keyword search | Resmi | Pencarian kata kunci, 2.200 kueri/24 jam, maks. 100 hasil; perlu izin `threads_keyword_search` | Hampir real-time | Sejak 2023-07-05 | Rp0 | Rendah | 3–4 hari (perkiraan) | 3 |
| Facebook PPCA | Resmi | Page publik + komentar; tanpa grup, profil, atau pencarian post | Polling | Histori Page | Rp0 | Rendah; persetujuan sulit | 4–6 hari + review | 3 |
| Bright Data (scraping tanpa login) | Scraping publik | IG/FB publik | Polling | Tergantung target | 900 ribu item ≈ US$1.170 ≈ **Rp21 jt** (rentang 600 ribu–3 juta: Rp14–70 jt) | Sedang–tinggi | 3–5 hari (perkiraan) | 3 |
| Meta Content Library | Resmi khusus riset | Luas | – | – | Gratis | Hanya akademik/nirlaba; Bakom hampir pasti tidak memenuhi syarat | – | 1 |

**Catatan:**
- Meta menyatakan "Platform APIs are the only allowable means", kecuali ada izin tertulis.
- Bright Data menang melawan Meta di AS (2024-01-23) untuk scraping tanpa login. Itu hukum kontrak AS, bukan hukum Indonesia.
- Scraping dengan login atau akun palsu diperlakukan berbeda (kasus Voyager Labs).
- Threads di Indonesia: ad reach 8,15 juta (2,8%), data Oktober 2025. Ini ad reach, bukan MAU.
- Harga Apify untuk IG/FB tidak masuk laporan (UNVERIFIED).

**Instagram Graph API**
- Pros: gratis; bersih dari sisi ToS; komentar real-time di akun Bakom; metrik akun pejabat dan kementerian akurat.
- Cons: tidak ada pencarian kata kunci; 30 hashtag per minggu tidak cukup untuk puluhan isu; persetujuan App Review belum pasti.

**Bright Data**
- Pros: mengisi celah pencarian isu di IG/FB; tanpa infrastruktur sendiri; ada tier gratis 5 ribu record/bulan untuk uji coba.
- Cons: melanggar ToS Meta; data diproses di luar negeri (UU PDP Ps. 56); risiko reputasi kalau terungkap ke publik.

**Pilihan:** API resmi wajib (IG, Threads, ajukan PPCA). Bright Data hanya di Paket B ke atas, dengan kontrak tanpa retensi data.

### 3.4 TikTok

TikTok punya ad reach 180 juta (88,9% orang dewasa), sinyal media sosial terbesar di Indonesia. **Tidak ada jalur resmi untuk Bakom:**
- Research API hanya untuk akademisi AS/EEA/UK/CA/CH. Pemerintah tidak termasuk.
- Commercial Content API hanya iklan di Uni Eropa.
- Display API hanya untuk akun milik sendiri.
- ToS TikTok ROW (diperbarui 2025-12-01, hukum Singapura) melarang "automated scripts to collect information".

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln (240 ribu–1,2 juta item) | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| EnsembleData | API pihak ketiga (sistem unit) | Search kata kunci/hashtag (1 unit per 20 post), komentar (1 unit per 30) | Polling 15–30 menit | Dangkal untuk kata kunci (perkiraan) | US$100–400 ≈ **Rp1,8–7,2 jt** | Tinggi (ToS TikTok, diproses di luar negeri) | 3–5 hari | 4 |
| Bright Data | Scraping | Video + komentar | Polling | Dangkal | US$360–1.560 ≈ Rp6,5–28,1 jt | Tinggi | 3–5 hari | 3 |
| Apify (Clockworks) | Scraping | Field kaya, termasuk `locationCreated` | Polling | Dangkal | Video US$1,70/1k, komentar **US$5/1k** (FAQ) ⇒ US$1.040–5.200 ≈ Rp18,8–94 jt | Tinggi | 3–5 hari | 3 (untuk pilot) |
| TikAPI | Tidak resmi | – | – | – | Harga UNVERIFIED (halaman JS) | Tinggi | – | 2 |
| Display API | Resmi | Akun Bakom saja | – | – | Rp0 | Rendah | 2 hari | 2 |

Cara menghitung EnsembleData pada volume tinggi:
- 8 ribu video/hari ≈ 400 unit, dan 32 ribu komentar/hari ≈ 1.070 unit. Totalnya sekitar 1.500 unit/hari, tepat di batas paket US$100.
- Disarankan paket US$200 (5.000 unit/hari). Pakai US$400 kalau YouTube juga lewat EnsembleData.

**EnsembleData**
- Pros: biaya paling rendah dan bisa diprediksi; satu vendor untuk TikTok dan YouTube; tidak perlu infrastruktur scraping.
- Cons: melanggar ToS TikTok; offshore; biaya unit per endpoint belum semuanya jelas.

**Apify**
- Pros: field paling kaya; mudah ganti Actor; cocok untuk pilot.
- Cons: harga komentar bertentangan di halamannya sendiri (US$0,50 vs US$5 per 1k); Actor bisa rusak tanpa pemberitahuan.

**Pilihan:** EnsembleData, dengan Bright Data sebagai cadangan.

### 3.5 YouTube

Ad reach YouTube di Indonesia 151 juta (52,7%).

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| YouTube Data API v3 | Resmi | Video, komentar, channel | Polling | Penuh | Rp0. **`search.list` 100 panggilan/hari**; endpoint lain 10.000 unit/hari | Rendah | 3–5 hari + pengajuan kuota | 4 |
| EnsembleData (YouTube) | Pihak ketiga | Komentar (1 unit per 10 komentar); biaya search tidak ditemukan | Polling | – | Masuk paket US$200–400 | Sedang–tinggi | 2–3 hari | 3 |
| Bright Data | Scraping | Video + komentar | Polling | – | ~US$1,50/1k (berlaku untuk YouTube: UNVERIFIED) | Sedang–tinggi | 3–5 hari | 2 |

**Koreksi penting:** pencarian isu untuk 30–50 isu setiap 15 menit butuh sekitar 3–5 ribu panggilan search per hari. Kuota default hanya 100 per hari. Pilihannya: ajukan tambahan kuota, atau pantau daftar channel tetap (media, kementerian, influencer) lalu tarik komentarnya lewat endpoint 1 unit.

**YouTube Data API**
- Pros: resmi; gratis; komentar lengkap.
- Cons: penemuan isu lewat kata kunci terkunci 100 panggilan/hari; persetujuan tambahan kuota belum pasti.

**Pilihan:** API resmi + watchlist channel. EnsembleData hanya untuk menambal kuota search.

### 3.6 Telegram dan platform lain

Bagian laporan riset untuk kategori ini terpotong, jadi sebagian besar angka di sini UNVERIFIED.

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| Telegram API (kanal publik) | Resmi, lewat akun pengguna (UNVERIFIED) | Kanal publik | Hampir real-time | Histori kanal | Rp0 + compute | Sedang (ToS belum dibaca) | 3–5 hari (perkiraan) | 3 |
| Google Trends | Resmi/alpha (UNVERIFIED) | Minat pencarian untuk Viral Meter | Per jam/hari | Panjang | Rp0 | Rendah | 2 hari | 3 |
| WhatsApp Channels, Kaskus, SnackVideo, Reddit | Beragam | Niche: Kaskus 2,42 juta kunjungan Sep 2025 dan menurun; SnackVideo 43 juta MAU (data 2022, sudah lama) | – | – | – | – | – | 1 |

Penetrasi Telegram 58,4% hanya dari sumber sekunder (UNVERIFIED).

**Pilihan:** Telegram untuk daftar kanal publik tertentu, dan Google Trends sebagai sinyal tambahan Viral Meter.

### 3.7 Platform all-in-one

| Opsi | Akses | Cakupan | Real-time | Historis | Biaya/bln | Risiko legal | Effort | Skor |
|---|---|---|---|---|---|---|---|---|
| NoLimit | Vendor lokal; cara mengumpulkan data UNVERIFIED | FB, X, IG, YT, Threads, TikTok, LinkedIn + berita; paket pemerintah termasuk alert media cetak | Diklaim real-time (UNVERIFIED) | 7 hari (Custom bisa lebih) | Advanced Rp7,5 jt. 210 objek (30 isu × 7 platform) ≈ **Rp55,5 jt**, belum termasuk kuota stream. Volume kita 12–60 kali kuota Advanced, jadi harus paket Custom | Sedang; tersedia on-prem/VPC | 3–5 hari (push ke data warehouse) | 4 |
| Drone Emprit (Media Kernels) | Vendor lokal; cloud/on-prem/hybrid | X, FB, IG, TikTok, berita; analisis jaringan dan narasi | UNVERIFIED | UNVERIFIED | Quote | Sedang. Ada listing tidak sah di INAPROC (klarifikasi 2026-10-12) | 2–4 minggu | 3 |
| Binokular | Vendor lokal | 10.000 media online, 200 cetak, 34 TV + sosial | UNVERIFIED | Ada arsip | Quote | UNVERIFIED | UNVERIFIED | 3 |
| Talkwalker | Global | Ekspor X hanya ID, author, sentimen; FB/IG/TikTok tidak bisa diekspor | Ya | Ya | Quote | Tinggi (offshore) | 5–10 hari | 1 |
| Brandwatch | Global | Teks X dibuang; berita hanya cuplikan 256 karakter; server di AS, Belgia, Jerman, UK, Irlandia | Ya | Ya | Quote | Tinggi | 5–10 hari | 1 |

**NoLimit**
- Pros: harga Rupiah dipublikasikan; daftar platform paling lengkap; opsi on-prem/VPC; referensi kementerian; data mentah bisa diunduh.
- Cons: harga per objek membengkak kalau isunya banyak; backfill 7 hari; tidak ada API terdokumentasi; cara mengumpulkan data belum jelas; Human Validator menambah 50% biaya.

**Drone Emprit**
- Pros: keahlian narasi dan jaringan Indonesia sangat dalam; opsi on-prem; entitas lokal.
- Cons: harga dan API tidak dipublikasikan; ada kebingungan pengadaan di INAPROC; pendirinya aktif berkomentar politik di publik, sehingga netralitas bisa dipertanyakan.

**Pilihan:** suite global tidak cocok karena data mentah tidak bisa diserahkan dan servernya di luar negeri. Di antara vendor lokal, NoLimit dan Drone Emprit dibandingkan lewat tender hanya untuk Paket C.

### 3.8 Media cetak, TV, radio

| Opsi | Akses | Cakupan | Biaya/bln | Skor |
|---|---|---|---|---|
| Binokular (Newstensity) | Lisensi lokal | 200 cetak, 34 TV | Quote | 4 |
| NoLimit (paket pemerintah) | Lisensi lokal | Alert media cetak; cakupan TV UNVERIFIED | Quote | 3 |
| Bangun sendiri (e-paper, transkripsi TV) | – | Tidak diriset | UNVERIFIED | 1 |

**Radio:** belum ada opsi yang terverifikasi.

**Pilihan:** Binokular, hanya kalau Bakom memang meminta media cetak dan TV.

---

## 4. Paket rekomendasi berjenjang

### (A) Hemat / MVP: sekitar Rp17–35 jt/bln

| Komponen | Biaya/bln |
|---|---|
| Berita: RSS diperluas ke ~150 outlet, NewsAPI.ai 5K, GDELT (1 permintaan/5 detik) | Rp1,6–2,9 jt |
| X API pay-per-use: 100–200 ribu post + counts per jam untuk 30 isu (~21.600 permintaan) | US$600–1.100 ≈ Rp10,8–19,8 jt |
| Meta: IG Graph API, Threads keyword search, ajukan PPCA | Rp0 |
| YouTube Data API: watchlist channel, ajukan tambahan kuota | Rp0 |
| TikTok: EnsembleData | US$100–200 ≈ Rp1,8–3,6 jt |
| Compute di cloud terdaftar Komdigi atau PDN | Rp3–8 jt (UNVERIFIED) |

- **Cakupan:** berita nasional dan alert X real-time. Meta hanya akun resmi. TikTok lewat kata kunci.
- **Posisi hukum:** hampir semuanya resmi. Satu-satunya pengecualian TikTok.
- **Yang tidak terlihat:** percakapan publik IG/FB di luar akun yang dipantau, media daerah tanpa RSS, cetak/TV, Telegram.

### (B) Standar (direkomendasikan): sekitar Rp55–130 jt/bln

| Komponen | Biaya/bln |
|---|---|
| Paket A, ditambah crawler sendiri untuk 200–300 outlet | Compute |
| X naik ke 300–900 ribu post | Rp27–81 jt |
| EnsembleData US$400 untuk TikTok + komentar YouTube | Rp7,2 jt |
| Bright Data untuk IG/FB publik tanpa login | Rp9–21 jt |
| Telegram kanal publik + Google Trends | Compute |
| Compute | Rp8–15 jt (UNVERIFIED) |

- **Cakupan:** semua platform utama, berita nasional dan daerah.
- **Posisi hukum:** resmi untuk berita, X, YouTube dan akun Meta. Scraping publik tanpa login untuk TikTok dan sebagian IG/FB, dengan vendor tanpa retensi.
- **Yang tidak terlihat:** grup FB tertutup, WhatsApp, cetak/TV/radio, X di atas 3 juta post/bulan.

### (C) Premium / lengkap: Rp130 jt sampai lebih dari Rp250 jt/bln (sebagian besar dari quote, UNVERIFIED)

- **Isi paket:** Paket B, ditambah NoLimit Custom on-prem/VPC (lantai harga Rp55,5 jt + kuota stream) **atau** Drone Emprit on-prem, ditambah Binokular untuk cetak dan TV.
- **Cakupan:** paling lengkap, ada validasi silang dan dashboard analis siap pakai.
- **Posisi hukum:** sebagian tanggung jawab koleksi berpindah ke vendor lokal. Cara mereka mengumpulkan data harus diaudit.
- **Yang tidak terlihat:** WhatsApp, grup tertutup, radio.

---

## 5. Matriks risiko dan mitigasi (8 teratas)

| # | Risiko | Dampak | Kemungkinan | Mitigasi |
|---|---|---|---|---|
| 1 | Residensi data: pelabelan TypeSafe Jev dan vendor di luar negeri bertentangan dengan Permenkomdigi 5/2025. Ps. 87 mewajibkan proses di Indonesia; Ps. 88 hanya mengizinkan offshore lewat keputusan komite menteri; Ps. 96 mewajibkan PDN atau cloud terdaftar | Tinggi | Tinggi | Pindahkan pelabelan ke Indonesia. Pakai PDN atau cloud terdaftar Komdigi. Vendor hanya mengambil dan meneruskan data, tanpa retensi (tertulis di DPA). Data terbatas dan tertutup dienkripsi (Ps. 90) |
| 2 | Larangan *surveillance* di X: akses dicabut kalau dianggap memantau unjuk rasa atau afiliasi politik | Tinggi | Sedang | Batasi ke analitik isu agregat. Tanpa skor sikap per orang dan tanpa pelacakan aksi massa. Dokumentasikan use case |
| 3 | Scraping melanggar ToS TikTok dan Meta, sehingga ada risiko reputasi pemerintah | Sedang–tinggi | Sedang | Utamakan jalur resmi. Hanya scraping tanpa login, tanpa akun palsu. Minta indemnity dari vendor. Bakom menyetujui secara tertulis |
| 4 | UU PDP Ps. 56 (diperkuat MK 2026-01-19): username dan komentar adalah data pribadi | Tinggi | Tinggi | Pseudonimkan warga biasa saat ingest. Identitas hanya disimpan untuk pejabat dan lembaga. Tetapkan batas retensi. DPA dengan setiap vendor |
| 5 | Kuota YouTube `search.list` 100/hari dan App Review Meta ditolak | Sedang | Tinggi | Ajukan kuota dan App Review minggu ini. Siapkan watchlist channel/Page dan cadangan EnsembleData |
| 6 | Google News RSS melanggar ToS dan tidak bisa dibela saat audit | Sedang | Pasti | Hentikan. Ganti dengan crawler + NewsAPI.ai |
| 7 | Harga atau kebijakan vendor berubah (X sering berubah; harga Apify bertentangan; batas 3 juta) | Sedang | Sedang | Lapisan abstraksi konektor, minimal 2 vendor per platform, batas anggaran harian |
| 8 | Pengadaan atau vendor tidak sah (listing Drone Emprit di INAPROC) | Sedang | Rendah–sedang | Beli hanya lewat kanal yang terverifikasi langsung dengan vendor |

---

## 6. Keputusan yang perlu diambil dan pertanyaan

**Keputusan untuk ALVA dan Bakom:**
1. Paket mana yang dipakai: A dulu lalu B (disarankan), atau langsung C?
2. Apakah Bakom menerima scraping publik tanpa login untuk TikTok dan IG/FB, secara tertulis?
3. Di mana infrastruktur ditempatkan: PDN atau cloud terdaftar Komdigi? Apakah pelabelan dipindah dari TypeSafe Jev?
4. Berapa batas anggaran X per bulan (batas resmi 3 juta post)?
5. Apakah media cetak, TV dan radio wajib ada?

**Pertanyaan untuk Bakom:**
- Klasifikasi data COMINT apa: terbuka, terbatas, atau tertutup? Ini menentukan kewajiban enkripsi dan lokasi data.
- Apakah daftar kata kunci isu dianggap rahasia? Kalau ya, vendor luar negeri tidak boleh menerimanya.
- Apakah Bakom mau mengajukan App Review Meta dan tambahan kuota YouTube atas nama lembaga?

**Pertanyaan untuk vendor:**
- NoLimit dan Drone Emprit: cara mengumpulkan data (API resmi atau scraping); harga stream untuk 0,6–3 juta/bulan; push ke data warehouse; on-prem/VPC; lokasi server.
- EnsembleData dan Bright Data: biaya unit per endpoint YouTube/IG; kesediaan tanpa retensi; DPA.
- X: apakah data author ditagih sebagai User read? Status Enterprise untuk instansi pemerintah?
- NewsAPI.ai: berapa jumlah outlet Indonesia?

**Tiga ketidakpastian terbesar:**
1. Penafsiran Permenkomdigi 5/2025 untuk data publik yang dikumpulkan dari luar negeri. Tanggal pengundangan 2025-03-25 juga belum terkonfirmasi di teks resmi.
2. Biaya X yang sebenarnya, kalau objek author ikut ditagih (bisa sampai ~3 kali lipat).
3. Apakah App Review Meta dan tambahan kuota YouTube disetujui untuk Bakom atau ALVA.

---

## 7. Sumber (semua diakses 2026-10-22)

**X**
- X pricing: https://docs.x.com/x-api/getting-started/pricing
- X search: https://docs.x.com/x-api/posts/search/introduction
- X filtered stream: https://docs.x.com/x-api/posts/filtered-stream/introduction
- X restricted use: https://docs.x.com/developer-terms/restricted-use-cases
- X policy: https://docs.x.com/developer-terms/policy
- X ToS (liquidated damages, UNVERIFIED, HTTP 402): https://x.com/en/tos
- Brandwatch × X: https://www.brandwatch.com/partnerships/x/
- Harga Enterprise (sekunder, angka 2023): https://www.blotato.com/blog/twitter-api-pricing
- twitterapi.io: https://twitterapi.io/pricing

**Meta**
- Threads keyword search: https://developers.facebook.com/docs/threads/keyword-search
- IG recent_media: https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-hashtag/recent-media.md
- IG Business Discovery: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery
- FB PPCA: https://developers.facebook.com/docs/features-reference/page-public-content-access
- Meta automated data collection: https://developers.facebook.com/docs/development/terms-and-policies/automated-data-collection
- Meta v. Bright Data: https://www.quinnemanuel.com/the-firm/news-events/client-alert-meta-v-bright-data-significant-decision-for-web-scraping-industry/
- Meta Content Library: https://transparency.meta.com/researchtools/meta-content-library

**Data pengguna Indonesia**
- DataReportal Indonesia 2026: https://datareportal.com/reports/digital-2026-indonesia

**TikTok**
- Research API: https://developers.tiktok.com/products/research-api
- Commercial Content API: https://developers.tiktok.com/products/commercial-content-api
- Display API: https://developers.tiktok.com/doc/display-api-overview
- ToS TikTok ROW: https://www.tiktok.com/legal/page/row/terms-of-service/en

**YouTube**
- Kuota: https://developers.google.com/youtube/v3/determine_quota_cost
- search.list: https://developers.google.com/youtube/v3/docs/search/list

**Vendor scraping**
- Apify TikTok: https://apify.com/clockworks/tiktok-scraper dan https://apify.com/clockworks/tiktok-comments-scraper
- EnsembleData: https://ensembledata.com/pricing
- Bright Data: https://brightdata.com/pricing/web-scraper
- TikAPI (UNVERIFIED): https://tikapi.io/pricing

**Regulasi**
- Permenkomdigi 5/2025: https://domain.go.id/file-landing/PM-Komdigi-No-5-Tahun-2025.pdf
- Putusan MK UU PDP: https://www.hukumonline.com/berita/a/transfer-data-lintas-negara-dan-ilusi-pelindungan-data-pribadi-pasca-putusan-mk-lt6981468330d9c
- UU 28/2014 Ps. 43c: https://id.wikisource.org/wiki/Halaman:UU_28_2014.pdf/73

**Berita**
- Google News RSS: https://news.google.com/rss/search?q=bakom&hl=id&gl=ID&ceid=ID:id
- Decoder link Google News: https://gnews.readthedocs.io/en/latest/usage/url-resolution.html
- GDELT DOC 2.0 (posting tahun 2017): https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
- GDELT API (respons langsung): https://api.gdeltproject.org/api/v2/doc/doc
- BigQuery: https://cloud.google.com/bigquery/pricing
- NewsAPI.ai: https://newsapi.ai/plans
- Dewan Pers: https://datapers.dewanpers.or.id/site/iframe-verified
- Data jumlah pers: https://dataindonesia.id/varia/detail/data-jumlah-perusahaan-pers-di-indonesia-yang-terverifikasi-per-22-april-2025

**Suite dan vendor lokal**
- NoLimit: https://nolimit.id/harga dan https://nolimit.id/government
- Talkwalker: https://developer.talkwalker.com/docs/getting-started/api-restrictions
- Brandwatch: https://developers.brandwatch.com/docs/data-restrictions dan https://privacy.cision.com/Sub-Processors
- Media Kernels / Drone Emprit: https://mediakernels.com/ dan https://mediakernels.com/our-products/drone-emprit/
- Binokular: https://binokular.net/

**Platform lain**
- Kaskus (Semrush): https://cw.semrush.com/website/kaskus.co.id/overview
- SnackVideo (Ipsos 2023): https://www.ipsos.com/sites/default/files/ct/news/documents/2023-03/Ipsos%20X%20SnackVideo%20Indonesia%20Short%20Video%20White%20Paper%202023_0306%28007%29pdf.pdf

**Catatan:** bagian laporan tentang Telegram, Google Trends, harga Apify IG/FB, dan media cetak/TV/radio terpotong. Angka di bagian itu ditandai UNVERIFIED dan perlu riset lanjutan sebelum diajukan ke Bakom.