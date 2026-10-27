"""Writes pipeline/tests/fixtures/reports/topik_msci_24okt.json: the "Analisis Topik" example, transcribed from the
24 Okt 2026 MSCI policy analysis the client shared (13 pages). Text verbatim with **bold** and ^n^ (source numbers);
chart series read off the reference images where the PDF prints no table (marked "estimasi" below)."""
import json
import os
import sys
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))


def T(columns, rows, widths=None, title=None, status=None):
    return {"t": "table", "title": title, "columns": columns, "rows": rows, "widths": widths, "status_col": status}


def P(text):
    return {"t": "p", "text": text}


def B(title, items):
    return {"t": "bullets", "title": title, "items": items}


def C(style, text):
    return {"t": "callout", "style": style, "text": text}


def COLS(widths, *columns):
    return {"t": "cols", "widths": widths, "columns": list(columns)}


def CH(kind, caption, **kw):
    return {"t": "chart", "kind": kind, "caption": caption, **kw}


# p1 chart: IHSG and USD/IDR, Sep 2025 – Okt 2026 (estimasi from the reference line; peaks and the 23/10 close are printed)
X1 = ["Sep 25", "", "Okt", "", "Nov", "", "Des", "", "Jan 26", "", "Feb", "", "Mar", "", "Apr", "", "Mei", "", "Jun", "", "Jul", "", "Agu", "", "Sep", "", "Okt", "", ""]
IHSG1 = [7750, 7950, 8050, 8100, 8150, 8300, 8450, 8550, 8700, 9135, 8300, 8250, 7700, 7100, 6960, 7650, 7000, 6100, 5620, 6200, 6240, 5900, 6100, 6520, 6650, 6600, 6050, 4997, 5439]
USD1 = [16450, 16500, 16580, 16650, 16700, 16760, 16800, 16820, 16820, 16900, 16810, 16850, 16900, 17000, 17110, 17300, 17550, 17800, 17900, 18000, 18010, 17900, 17820, 17750, 17720, 17800, 17900, 18000, 18053]
EVENTS1 = [(10, "E1"), (15, "E2"), (16, "E3"), (18, "E4"), (22, "E5"), (27, "E6")]

page1 = {"type": "t_cover", "cover": True, "eyebrow": "ANALISIS KEBIJAKAN · 24 OKTOBER 2026",
         "title": "MSCI vs Indonesia: Kronologi, Aktor, Dampak, dan Jaringan di Balik “Ancaman Standalone”",
         "lede": "Pada 15/10/2026 MSCI Inc. membuka konsultasi untuk memindahkan Indonesia dari **Emerging Market** ke **Standalone**. Ini puncak dari sembilan bulan peringatan soal free float dan transparansi kepemilikan. IHSG anjlok **11,57% dalam sehari**, terburuk sejak 1998, dan publik terbelah antara narasi “kedaulatan” dan “benahi pasar”.",
         "blocks": [
             {"t": "kpis", "items": [
                 {"value": "−37,8% YTD", "text": "IHSG 5.439 per 23/10. Puncak 9.134,7 (20/1), dasar 4.996,6 (19/10) ^34,63^.", "dark": True},
                 {"value": "1,16% → 0,43%", "text": "Bobot Indonesia di MSCI EM, 31/12/2025 → 30/9/2026. Konstituen 18 → 9 ^2^."},
                 {"value": "Rp94,87 T", "text": "Jual bersih asing sepanjang 2026 hingga 23/10. Estimasi arus keluar pasif jika Standalone: US$4–5,6 miliar ^34,32^."},
                 {"value": "PRS −16,3", "text": "Reaksi publik terhadap pemerintah: **cenderung kontra**. Komentar C −34,0 (n=238), MAS +10,7, Viral Meter 64,7 (Mid) ^65^."}]},
             CH("lines", "IHSG (indeks) dan USD/IDR, Jun 2025–Okt 2026, dengan enam peristiwa MSCI (E1–E6). Data: Yahoo Finance ^63^.",
                x=X1, series=[{"name": "IHSG (kiri)", "values": IHSG1, "color": "blue", "width": 2.2},
                              {"name": "USD/IDR (kanan)", "values": USD1, "color": "red", "axis": "right"}],
                events=[{"i": i, "label": l} for i, l in EVENTS1], y=[4500, 9500], y2=[16000, 19000], height=230,
                notes=[{"i": 9, "text": "Puncak 9.135\n(20/1/26)"}, {"i": 27, "text": "Terendah 4.997\n(19/10/26)", "below": True}]),
             COLS([1.15, 1],
                  [{"t": "bullets", "title": "Temuan kunci", "items": [
                      "**MSCI menilai masalahnya “pasar, bukan indeks”.** Tuntutannya konsisten sejak Januari: free float, transparansi pemegang saham, dan penegakan hukum terhadap konsentrasi kepemilikan. Reformasi OJK/BEI (ambang 1%, free float 15%) dinilai belum cukup ^1,3,24^.",
                      "**Guncangannya idiosinkratik.** Korelasi harian IHSG–EEM hanya 0,05–0,12, sedangkan IHSG–EIDO naik dari 0,76 ke 0,88. Pasar EM global tidak ikut jatuh.",
                      "**Ekonomi riil tertekan, tetapi tidak runtuh.** IKK BI turun 127,0 → 118,1 (Jan–Sep). Investasi PMA tetap tumbuh 7,1–7,6% yoy. Korelasi tidak sama dengan kausalitas.",
                      "**Aktor terbelah.** Teknokrat, Danantara, analis, dan FT membenarkan substansi MSCI. Presiden, Banggar DPR, dan M. Lutfi menantang atau menuding pihak asing. GIC/Temasek membantah tudingan itu.",
                      "**Kepuasan terhadap Presiden sudah turun sebelum guncangan Oktober** (SMRC 81,2% → 51,1%; PPI 65,2%). Belum ada survei pasca-15/10. Dampak ke PTS masih indikatif negatif."]}],
                  [{"t": "boxes", "title": "Rekomendasi inti", "items": [
                      {"title": "Komunikasi (Bakom)", "items": ["Satu pintu, satu narasi: **“reformasi untuk investor domestik”**, bukan “melawan MSCI”.", "Jangan mengadopsi tudingan konspirasi GIC/Temasek atau Haji Isam/BYAN."]},
                      {"title": "OJK/BEI", "items": ["Kirim tanggapan konsultasi berbasis data jauh sebelum 30/4/2027, lengkap dengan peta jalan penegakan HSC.", "Publikasikan data free float dan kepemilikan ≥1% secara bulanan dan terbuka."]}]}])]}

page2 = {"type": "t_section", "no": "01", "label": "PROFIL MSCI", "title": "Profil MSCI Inc.: Dari Morgan Stanley ke Penentu Arus Modal Global", "blocks": [COLS([1, 1],
    [P("**MSCI Inc.** (NYSE: MSCI, berkantor pusat di New York) adalah penyedia indeks, analitik risiko, data ESG/iklim, dan data aset privat. Akarnya adalah indeks **Capital International** (1968/69). Sejak 1986 indeks ini dilisensikan dan diberi merek oleh **Morgan Stanley**, sehingga lahir nama “Morgan Stanley Capital International”. MSCI mengakuisisi Barra pada 2004, IPO pada November 2007, dan **sepenuhnya lepas dari Morgan Stanley pada Mei 2009** ^53^."),
     P("**Kepemimpinan.** Henry A. Fernandez menjabat CEO sejak 1998 dan Chairman sejak 2007. Baer Pettit tidak lagi menjabat Presiden/direktur per 1/3/2026 ^54^."),
     P("**Mengapa MSCI berkuasa?** Per Q3 2026, aset ETF yang mengacu pada indeks MSCI mencapai **US$2,91 triliun** ^52^. Ditambah dana aktif yang memakai MSCI EM sebagai tolok ukur, setiap perubahan klasifikasi otomatis menggeser alokasi modal. MSCI tidak membeli atau menjual saham, tetapi “aturan mainnya” diikuti triliunan dolar."),
     P("**Kerangka klasifikasi.** MSCI menilai tiga hal: perkembangan ekonomi, ukuran dan likuiditas, serta **aksesibilitas pasar**. Aksesibilitas mencakup keterbukaan bagi kepemilikan asing, arus informasi, dan stabilitas kelembagaan. Status **Standalone** berada di luar indeks komposit EM maupun FM ^56^."),
     C("dark", "**Inti argumen MSCI (15/10/2026).** Kelanjutan status EM *“no longer appropriate”*. Status Frontier juga *“would not properly recognize the depth of the market problems”*. Masukan dibuka hingga **30/4/2027**, keputusan paling lambat **30/6/2027**, dan pembekuan indeks tetap berlaku ^1,2^.")],
    [T(["Item", "Nilai", "Sumber"], [["**Pendapatan FY2025**", "US$3,134 miliar (+9,7%)", "51"], ["**Indeks**", "US$1,787 miliar", "51"], ["**Analitik**", "US$714,4 juta", "51"],
       ["**Sustainability & Climate**", "US$353,9 juta", "51"], ["**Private Assets**", "US$279,3 juta", "51"], ["**Pendapatan Q3 2026**", "US$892,0 juta (+12,4% yoy)", "52"],
       ["**AUM ETF berbasis indeks MSCI**", "US$2,9055 triliun (rekor)", "52"], ["**Harga saham MSCI**", "US$575,3 (27/1) → US$615,6 (23/10): **+7,0%**", "63"],
       ["**Kap. MSCI Indonesia Index**", "US$119,1 miliar → US$53,4 miliar (−55%)", "2"], ["**Konstituen MSCI Indonesia**", "18 → 9; Financials 71,7%", "2"]], [0.36, 0.5, 0.14], "Fakta kunci"),
     B("Jejak MSCI di kawasan", ["Kontak klien dalam dokumen konsultasi mencantumkan Singapura, Malaysia, Thailand, dan kantor regional lain. **Tidak ada baris kontak Indonesia** ^2^.",
       "Di MCR 2026 yang sama, MSCI memperingatkan Turki, menaikkan Yunani ke DM, memindahkan Bulgaria ke Frontier, dan menempatkan Bangladesh dalam risiko Standalone. Indonesia bukan satu-satunya sasaran ^15^.",
       "Rekam jejak: media mencatat ~83% konsultasi penurunan berakhir dengan penurunan status. Hanya Peru dan Nigeria yang “selamat” (klaim media, belum kami uji) ^42,69^."]),
     C("note", "**Catatan:** Kenaikan harga saham MSCI sepanjang krisis menunjukkan bisnis MSCI tidak dirugikan oleh penurunan Indonesia. Bobot Indonesia otomatis dialihkan ke konstituen EM lain.")])]}

TL = ["Tanggal", "Pernyataan / aksi MSCI", "Respons Indonesia & pasar", "Sumber"]
TLW = [0.13, 0.4, 0.4, 0.07]
page3 = {"type": "t_section", "no": "02", "label": "TIMELINE", "title": "Kronologi Pernyataan MSCI tentang Indonesia (Sep 2025 – Okt 2026)", "blocks": [
    P("Kolom kiri memuat **pernyataan/aksi MSCI**, kolom kanan **respons Indonesia dan pasar**. Tanggal mengikuti publikasi sumber, dan pengumuman MSCI biasanya keluar setelah pasar New York tutup (WIB +1 hari)."),
    T(TL, [["**Sep–Okt 2025**", "MSCI berkonsultasi soal pemakaian laporan KSEI Monthly Holding Composition untuk estimasi free float (hasil ≤30/1/2026).", "Pasar menunggu. Belum ada respons politik.", "4"],
           ["**27/1/2026**", "**Hasil konsultasi:** data KSEI tidak diadopsi. **Pembekuan sementara:** tidak ada kenaikan FIF/NOS, penambahan IMI, atau migrasi ke atas. Bila tak ada kemajuan hingga Mei 2026, opsi pemangkasan bobot atau reklasifikasi ke Frontier.", "28/1: IHSG −7,35% (intraday −8,8%), trading halt. 29/1: turun lagi ~8% dan halt.", "3,5"],
           ["**30/1/2026**", "–", "Dirut BEI Iman Rachman mundur. Ketua OJK Mahendra Siregar, Inarno Djajadi, dan I.B. Aditya Jayaantara juga mundur. Kerugian nilai pasar ~US$80 miliar.", "6,70"],
           ["**3/2/2026**", "–", "Menkeu Purbaya menilai peringatan MSCI “hal baik” untuk *“remove the disease in our market”*.", "7"],
           ["**9/2/2026**", "–", "OJK–BEI–KSEI: keterbukaan pemegang >1% bulanan, klasifikasi investor SID 39 kategori, free float 7,5% → 15% bertahap. FTSE menunda perubahan indeks Indonesia.", "8,9"],
           ["**11–12/2/2026**", "–", "Hashim Djojohadikusumo: Prabowo “murka”; MSCI disebut sudah mengirim 4 surat. Klaim surat ini **dipersengketakan** (Plt. pimpinan BEI menyatakan tidak menerima).", "10"],
           ["**3/3 · 31/3 · 8/4**", "–", "Ambang keterbukaan diturunkan ke 1%. Aturan free float 15% (Peraturan I-A) berlaku. OJK menyatakan empat agenda reformasi tuntas.", "11,12"],
           ["**21/4/2026**", "**Pembaruan MSCI:** tinjauan diperpanjang hingga Juni.", "IHSG H+20 −18,9%.", "13"],
           ["**12/5/2026**", "**Tinjauan Mei:** 6 saham dikeluarkan (AMMN, BREN, TPIA, DSSA, CUAN; AMRT ke Small Cap) dan 13 small cap dihapus.", "OJK (Hasan Fawzi): *“short-term pain”*. FTSE menghapus 4 saham pada Juni.", "14"]], TLW),
    C("accent", "**Pola:** setiap pengumuman MSCI diikuti penurunan tajam IHSG lalu reformasi reaktif dari regulator. MSCI menilai reformasi Feb–Apr bagus di atas kertas tetapi lemah dalam penegakan. Itulah dasar eskalasi Oktober ^1,24^.")]}

page4 = {"type": "t_section", "no": "02", "label": "TIMELINE (LANJUTAN)", "title": None, "blocks": [
    T(TL, [["**23/6/2026**", "**MCR 2026:** Indonesia tetap EM. Konsultasi Frontier dimungkinkan bila tak ada kemajuan hingga tinjauan November 2026. Arus informasi dinilai memburuk (GMAR 18–19/6).", "IHSG H0 −3,6%, lalu pulih (H+20 +3,8%).", "15"],
           ["**Agt 2026**", "**Tinjauan Agustus:** pembekuan berlanjut, GOTO dihapus, CPIN ke Small Cap, 9 small cap dihapus (efektif 1/9).", "Reaksi pasar positif (H+20 +4,4%).", "16"],
           ["**15/10/2026 (NY)**", "**Konsultasi reklasifikasi ke Standalone.** Saham berbendera HSC akan dihapus, data keterbukaan 1% dipakai, masukan hingga 30/4/2027, keputusan ≤30/6/2027.", "Pemerintah “terkejut”; pertemuan di Bangkok sebelumnya tak mengubah sikap MSCI.", "1,2,18,19"],
           ["**16/10/2026**", "–", "**IHSG −11,57%** (terburuk sejak 1998), halt. OJK menjatuhkan denda Rp2,1 T (DSSA Rp1,5 T; IPO BREN Rp500 M; IPO CUAN Rp100 M). BEI: “Standalone bukan kasta terendah”.", "17,20,22,66"],
           ["**19/10/2026**", "MSCI bertemu BEI.", "BEI mengaku tak mendapat peringatan sebelumnya. 80 saham HSC dikeluarkan dari IHSG, batas ARB 7%.", "21,23"],
           ["**20/10/2026**", "MD MSCI Raman Aylur Subramanian dalam panggilan UBS (>100 investor): *“not an index issue but a market issue”*; perlu menyingkirkan “bad actors”.", "M. Lutfi menuding GIC/Temasek. DEN menghadap Presiden dan menyarankan reformasi dilanjutkan.", "24,28,47"],
           ["**21/10/2026**", "–", "**Prabowo:** “…MSCI… mau takut-takuti kita… bangsa Indonesia tidak takut siapa pun.” GIC/Temasek membantah (*“patently untrue”*). BI menahan BI-Rate 5,75%. Yield SBN 10 tahun 7,446% (+27,7 bp).", "25,27,35,36"],
           ["**22–23/10/2026**", "–", "Danantara: “jangan dianggap enteng”. OJK bertemu 336 investor asing. Goldman: arus keluar pasif US$5,6 miliar. Airlangga menyoroti free float dan demutualisasi. Fitch: tak ada dampak kredit langsung yang material.", "31,67,32,30,33"],
           ["**24/10/2026**", "–", "Dino Patti Djalal: “siasati, bukan dilawan”. Jual bersih asing Rp6,67 T sepekan (pekan sebelumnya Rp3,19 T).", "29,34"]], TLW),
    COLS([1, 1], [C("dark", "**Yang akan datang:** masukan publik hingga **30/4/2027**, keputusan **≤30/6/2027**. Pembekuan (tanpa penambahan saham/kenaikan bobot) berlaku sampai keputusan keluar ^1^.")],
         [C("warn", "**Klaim yang perlu diwaspadai:** (1) “MSCI mengirim 4 surat” dipersengketakan ^10^. (2) Judul “Rupiah tembus Rp20.000” ^49^ tidak didukung data: USD/IDR tertinggi di Yahoo Finance 18.190 (9/6/2026) dan 18.053 pada 23/10 ^63^.")])]}

AK = ["Aktor", "Pernyataan / posisi", "Src"]
page5 = {"type": "t_section", "no": "03", "label": "PEMETAAN AKTOR", "title": "Siapa Mendukung, Siapa Menantang MSCI", "blocks": [
    P("“Mendukung” berarti membenarkan substansi diagnosis MSCI (free float, transparansi, penegakan), bukan berarti setuju Indonesia diturunkan. “Menantang” berarti menolak, meremehkan, atau menuding motif MSCI."),
    COLS([1, 1],
         [{"t": "table", "title": "MEMBENARKAN SUBSTANSI MSCI", "tone": "pos", "columns": AK, "widths": [0.32, 0.56, 0.12], "status_col": None, "rows": [
             ["**Purbaya Y. Sadewa** (Menkeu saat itu)", "Peringatan MSCI “hal baik”, untuk “remove the disease in our market” (3/2)", "7"],
             ["**Pandu Sjahrir** (Danantara)", "Peringatan MSCI “jangan dianggap enteng”. Danantara masuk membeli saham (22/10)", "31"],
             ["**Airlangga Hartarto** (Menko Perekonomian)", "Masalahnya free float 15% dan demutualisasi, bukan fundamental (23/10)", "30"],
             ["**Friderica W. Dewi** (Ketua OJK)", "Mengakui kepada Presiden bahwa penegakan hukum pasar modal belum cukup keras (23/10)", "39"],
             ["**Dino Patti Djalal** (eks Wamenlu)", "“Siasati, bukan dilawan.” Usul satgas dan komunikasi satu pintu, tanpa buzzer (24/10)", "29"],
             ["**Financial Times** (editorial)", "“Indonesia should heed MSCI’s warning” (21/10)", "41"],
             ["**Macquarie Capital, INDEF**", "Penegakan hukum harus lebih keras; reformasi pasar modal perlu dipercepat", "44,45"],
             ["**DEN**", "Menyarankan Presiden melanjutkan reformasi pasar modal (20/10)", "47"]]}],
         [{"t": "table", "title": "MENANTANG / MENOLAK", "tone": "neg", "columns": AK, "widths": [0.32, 0.56, 0.12], "status_col": None, "rows": [
             ["**Presiden Prabowo Subianto**", "“…mau takut-takuti kita… bangsa Indonesia tidak takut siapa pun dan tidak akan gentar… kalau perlu penghematan besar-besaran” (21/10)", "25"],
             ["**Said Abdullah** (Ketua Banggar DPR)", "“MSCI bukan nabi”, wajar dikritik (18/10)", "26"],
             ["**M. Lutfi** (eks Mendag)", "Menuding GIC/Temasek di balik keputusan MSCI. Dibantah GIC/Temasek (“patently untrue”)", "27,28"],
             ["**BEI** (Iding Pardi, Jeffrey Hendrik)", "“Standalone bukan kasta terendah.” Mengaku tak diberi peringatan dan meminta klarifikasi MSCI", "22,23"],
             ["**Alethia Capital** (analis)", "Langkah MSCI “terlalu ekstrem” (20/10)", "43"],
             ["**Investor global** (panggilan UBS)", "Mendesak MSCI menjustifikasi peringatan yang “drastis” (20/10)", "24"]]},
          {"t": "table", "title": "PENENGAH / ADAPTIF", "tone": "neu", "columns": ["Aktor", "Posisi", "Src"], "widths": [0.32, 0.56, 0.12], "status_col": None, "rows": [
             ["**OJK** (institusi)", "Patuh dan reaktif: denda Rp2,1 T, bertemu 336 investor. Menyebut pernyataan Presiden “bukan menantang”", "20,67,39"],
             ["**Kemenkeu** (Suahasil Nazara)", "MSCI ranah OJK; penghematan dimaknai sebagai disiplin fiskal", "40"],
             ["**Kemlu**", "Menyiapkan diplomasi ekonomi", "68"],
             ["**BI / Fitch**", "BI-Rate ditahan 5,75%. Fitch: tak ada dampak kredit langsung", "35,33"],
             ["**Batavia AM**", "Standalone tidak berarti asing hengkang", "46"]]}]),
    C("dark", "**Bacaan politik:** Pemerintah berbicara dengan **dua suara**. Presiden memakai bingkai kedaulatan (“tidak takut”), sementara teknokrat (OJK, Menko, Danantara) mengakui substansi MSCI. Investor membaca inkonsistensi ini sebagai risiko kebijakan. Seorang ekonom AS menanggapi pidato Presiden secara “menohok” ^48^.")]}

# p6 event study (estimasi: H−20..H+20 every 5 days; H0, H+5 and H+20 from the table)
H = ["−20", "−15", "−10", "−5", "0", "5", "10", "15", "20"]
EV = {"E1 01/28": ([-5, -2, 0, 1, -7.4, -9.3, -8, -7, -8.3], [0.2, -0.3, 0.5, 0.9, 0.2, 0.2, 0.4, 0.8, 0.5]),
      "E2 04/21": ([-7, -6, -4, 0, -0.5, -6.9, -8, -15, -18.9], [-1.6, -1.2, -0.3, 0.5, 0, 0.5, 1.0, 1.6, 3.3]),
      "E3 05/13": ([11, 9, 4, 1, -2.0, -10.2, -12, -22, -10], [-1.6, -0.6, -0.4, 0.6, 0.7, 2.1, 2.6, 3.4, 3.6]),
      "E4 06/24": ([0, 1, -7, 0, -3.6, -6.7, -3, -1, 3.8], [-0.8, 0.4, 0.8, 0.2, 0, 0.4, 1.5, 1.5, 0.3]),
      "E5 08/12": ([-3, 0, -1, 0, 1.7, 3.7, 4, 5, 4.4], [2.0, 1.0, 1.6, 1.0, 0.1, -0.1, -0.3, -0.5, -1.2]),
      "E6 10/16": ([10, 7, 5, 1, -11.6, -7.2, None, None, None], [-0.5, 0.4, 0.5, 0.3, 1.0, 1.3, None, None, None])}
EVC = {"E1 01/28": "black", "E2 04/21": "grey", "E3 05/13": "lightblue", "E4 06/24": "green", "E5 08/12": "gold", "E6 10/16": "blue"}
page6 = {"type": "t_section", "no": "04", "label": "DAMPAK NYATA · FINANSIAL", "title": "Dampak Nyata (1): Ekonomi Finansial", "blocks": [
    COLS([1, 1],
         [CH("lines", None, title="IHSG: return kumulatif (%) vs H−1", x=H, series=[{"name": k, "values": v[0], "color": EVC[k], "width": 2.2 if k.startswith(("E6", "E1")) else 1.3} for k, v in EV.items()],
             events=[{"i": 4, "label": "", "dashed": True}], y=[-25, 15], height=210, legend="top", x_title="hari bursa relatif terhadap peristiwa")],
         [CH("lines", None, title="USD/IDR: perubahan kumulatif (%) vs H−1 (naik = rupiah melemah)", x=H, series=[{"name": k, "values": v[1], "color": EVC[k], "width": 2.2 if k.startswith(("E6", "E1")) else 1.3} for k, v in EV.items()],
             events=[{"i": 4, "label": "", "dashed": True}], y=[-2.5, 4.5], height=210, legend="top", x_title="hari bursa relatif terhadap peristiwa")]),
    P("Kiri: return kumulatif IHSG (%) H−20..H+20. Kanan: perubahan kumulatif USD/IDR (naik = rupiah melemah). CAR EIDO di tabel memakai model pasar terhadap EEM, estimasi [−120,−21] ^63^."),
    T(["Kode", "Tgl", "Peristiwa", "IHSG H0", "IHSG H+5", "IHSG H+20", "EIDO H0", "USD/IDR H+5", "CAR EIDO [0,+5]", "CAR EIDO [−5,+20]"],
      [["**E1**", "28/01", "Pembekuan (freeze) & ancaman Frontier", "−7,35", "−9,28", "−8,29", "−10,01", "+0,15", "−6,44", "−12,25"],
       ["**E2**", "21/04", "Update: keputusan ditunda ke Juni", "−0,46", "−6,87", "−18,86", "−1,23", "+0,48", "−6,78", "−15,83"],
       ["**E3**", "13/05", "Index review Mei: 6 saham dihapus", "−1,98", "−10,16", "−10,01", "−1,65", "+2,09", "−6,35", "−13,85"],
       ["**E4**", "24/06", "MCR Juni: status EM, ancaman konsultasi", "−3,56", "−6,66", "+3,82", "−3,77", "+0,41", "−5,02", "+14,91"],
       ["**E5**", "12/08", "Review Agustus: freeze berlanjut", "+1,69", "+3,73", "+4,36", "+1,68", "−0,13", "+2,55", "+7,33"],
       ["**E6**", "16/10", "Konsultasi Standalone", "−11,57", "−7,24", "–", "−14,90", "+1,29", "−7,55", "−5,49"]],
      [0.06, 0.07, 0.29, 0.07, 0.08, 0.08, 0.08, 0.09, 0.09, 0.09]),
    COLS([1, 1],
         [T(["Pasangan", "Pra (Jun 25–27/1)", "Pasca (28/1–23/10)", "Δ"],
            [["IHSG–EIDO", "0,76", "0,88", "+0,12"], ["IHSG–EEM", "0,05", "0,12", "+0,07"], ["IHSG–USD/IDR", "−0,17", "−0,19", "−0,02"], ["IHSG–BBCA", "0,50", "0,75", "+0,25"],
             ["IHSG–BBRI", "0,53", "0,80", "+0,27"], ["EIDO–EEM", "0,38", "0,27", "−0,11"], ["IHSG–S&P 500", "0,00", "0,12", "+0,12"], ["IHSG–DXY", "0,01", "−0,18", "−0,19"]],
            [0.34, 0.25, 0.27, 0.14], "Korelasi return harian: sebelum vs sesudah 27/1/2026")],
         [B("Bacaan", ["Empat dari enam peristiwa (E1, E2, E3, E6) diikuti CAR EIDO 5 hari antara −6,4% dan −7,6%; E4 −5,0%. Hanya E5 (pembekuan berlanjut tanpa eskalasi) yang positif. Ini “kejutan MSCI” yang terukur, di luar pergerakan EM.",
                       "**Guncangan khas Indonesia:** IHSG–EEM hanya 0,05 → 0,12. Keterkaitan dengan EIDO (dana asing) dan bank besar (BBCA/BBRI 0,50 → 0,75–0,80) menguat. Aksi jual terkonsentrasi di saham likuid milik asing.",
                       "**Rupiah:** korelasi IHSG–USD/IDR naik tipis (−0,17 → −0,19). Rupiah melemah 16.734 → 18.053 (27/1 → 23/10), juga dipengaruhi faktor global.",
                       "**Obligasi:** yield SBN 10 tahun 7,446% (+27,7 bp pada 21/10). BI menaikkan suku bunga deposit facility ke 5,00% ^35,36^."])])]}

M7 = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep"]
page7 = {"type": "t_section", "no": "04", "label": "DAMPAK NYATA · EKONOMI RIIL", "title": "Dampak Nyata (2): Ekonomi Riil dan Transmisinya", "blocks": [
    COLS([1.2, 1, 1],
         [CH("lines", None, title="IHSG vs IKK BI", x=M7, series=[{"name": "IHSG", "values": [8330, 8235, 7048, 6957, 6127, 5643, 6236, 6525, 6071], "color": "blue", "width": 2},
                                                                  {"name": "IKK BI", "values": [127.0, 125.2, 122.9, 123.0, 120.9, 117.8, 116.8, 118.5, 118.1], "color": "red", "axis": "right"}],
             y=[5000, 9000], y2=[110, 130], height=170, legend="inside")],
         [CH("bars", None, title="Realisasi investasi (Rp T)", bars=[{"label": "TW I", "values": [498.8, 250.0]}, {"label": "TW II", "values": [511.8, 257.7]}, {"label": "TW III", "values": [528.7, 270.2]}],
             legend=["Total", "PMA"], height=170)],
         [CH("bars", None, title="Kap. MSCI Indonesia (US$ miliar)", bars=[{"label": "Des 25", "values": [119.1]}, {"label": "Mar 26", "values": [92.0]}, {"label": "Jun 26", "values": [64.0]}, {"label": "Sep 26", "values": [53.4]}],
             height=170, highlight_last=True)]),
    P("Kiri: IHSG vs Indeks Keyakinan Konsumen (IKK) BI. Tengah: realisasi investasi BKPM. Kanan: kapitalisasi MSCI Indonesia Index ^38,37,2^."),
    COLS([1, 1],
         [T(["Bulan", "IHSG akhir bulan", "USD/IDR rata-rata", "IKK BI"], [[f"2026-0{i + 1}", a, b, c] for i, (a, b, c) in enumerate([("8.330", "16.800", "127,0"), ("8.235", "16.811", "125,2"), ("7.048", "16.902", "122,9"), ("6.957", "17.111", "123,0"), ("6.127", "17.547", "120,9"), ("5.643", "17.898", "117,8"), ("6.236", "18.010", "116,8"), ("6.525", "17.819", "118,5"), ("6.071", "17.718", "118,1")])], [0.25, 0.27, 0.28, 0.2]),
          T(["Korelasi bulanan (n=9)", "r"], [["IHSG – IKK", "0,91"], ["IKK – USD/IDR", "−0,96"], ["IHSG – USD/IDR", "−0,88"]], [0.75, 0.25]),
          T(["Investasi (Rp T)", "Total", "PMA", "PMA yoy %"], [["TW I-2026", "498,8", "250,0", "+7,2"], ["TW II-2026", "511,8", "257,7", "+7,1"], ["TW III-2026", "528,7", "270,2", "+7,6"]], [0.34, 0.22, 0.22, 0.22])],
         [{"t": "cards", "title": "Jalur transmisi finansial → riil", "grid": 2, "items": [
             {"title": "1. Arus modal", "text": "Jual bersih asing Rp94,87 T YTD; estimasi pasif US$4–5,6 miliar bila Standalone ^34,32^."},
             {"title": "2. Kurs & yield", "text": "Rupiah −7,3% sejak 27/1; yield SBN naik, biaya utang naik (Fitch) ^33,36^."},
             {"title": "3. Efek kekayaan", "text": "Kekayaan konglomerat −US$5,9 miliar dalam 2 hari; investor ritel merugi ^72^."},
             {"title": "4. Keyakinan", "text": "IKK turun 9 poin (127 → 118), tetapi masih optimis (>100) ^38^."}]},
          C("dark", "**Korelasi ≠ kausalitas.** Korelasi IHSG–IKK 0,91 (n=9) sangat tinggi tetapi indikatif. Keduanya juga dipengaruhi harga pangan, PHK, suku bunga, dan dolar AS. Tidak ada bukti bahwa MSCI menyebabkan turunnya IKK. Yang dapat dikatakan: penurunan pasar saham dan keyakinan konsumen bergerak searah."),
          B(None, ["**Investasi riil tetap tumbuh** (PMA +7,1–7,6% yoy). Investor langsung (FDI) dan investor portofolio merespons secara berbeda.",
                   "**Fiskal:** respons Presiden berupa “penghematan besar-besaran”; Kemenkeu memaknainya sebagai disiplin anggaran ^25,40^.",
                   "**Data belum tersedia:** IKK Oktober, PDB Q3, dan arus asing harian resmi."])])]}

page8 = {"type": "t_section", "no": "05", "label": "RESPONS PUBLIK", "title": "Respons Publik: Metode BAKOM DAILY", "blocks": [
    {"t": "kpis", "items": [
        {"value": "PRS −16,3", "text": "Cenderung kontra. PRS = 0,6·C* + 0,2·S* + 0,2·H*. MoE komentar ±17,9 (tidak indikatif) ^65^.", "dark": True},
        {"value": "C* −31,4", "text": "300 komentar TikTok → 238 valid setelah pembersihan (maks 3/akun, 20/post, tanpa duplikat; I/B dibuang) ^64^."},
        {"value": "S* +3,2 · H* +9,3", "text": "S: 144 post X + caption TikTok. H = MAS 24 jam, 66 judul berita unik (bobot tier) ^61,62,64^."},
        {"value": "Viral 64,7 (Mid)", "text": "Indeks 73,4 · momentum 51,5. Berita 24 jam 66, X 24 jam 519 ^61,62^."}]},
    COLS([1.1, 1],
         [CH("hbars", None, title="Komponen PRS (setelah shrinkage)", rows=[{"label": "C* komentar", "value": -31.4}, {"label": "S* caption/post", "value": 3.2}, {"label": "H* MAS", "value": 9.3}, {"label": "PRS", "value": -16.3, "strong": True}],
             x=[-50, 30], height=110),
          CH("bars", None, title="MAS harian (estimasi)", bars=[{"label": l, "values": [v]} for l, v in [("16/10", 12), ("17/10", 2), ("18/10", 22), ("19/10", 26), ("20/10", 30), ("21/10", 43.4), ("22/10", 20), ("23/10", 15), ("24/10", 8)]], height=110, signed=True),
          P("PRS dan komponen per fase. Fase 1: 16–19/10, Fase 2: 20–24/10."),
          CH("bars", None, title="Judul berita “MSCI” unik per bulan, 2026", bars=[{"label": l, "values": [v]} for l, v in [("Jan", 37), ("Feb", 60), ("Mar", 3), ("Apr", 14), ("Mei", 19), ("Jun", 44), ("Jul", 7), ("Agu", 14), ("Sep", 4), ("Okt", 744)]], height=110, highlight_last=True),
          CH("bars", None, title="Post X per hari (WIB)", bars=[{"label": l, "values": [v]} for l, v in [("18/10", 590), ("19/10", 1344), ("20/10", 732), ("21/10", 1459), ("22/10", 1339), ("23/10", 627), ("24/10", 345)]], height=110),
          P("Volume percakapan X per hari (WIB, 7 hari terakhir) dan judul berita unik “MSCI” per bulan ^61,62^.")],
         [B("Apa yang terjadi", ["**Fase 1 (pasca-anjlok): PRS −27,2**, komentar C −53,1. Publik menyalahkan pemerintah atas kerugian dan “kebobolan”.",
                                "**Fase 2 (pidato Presiden, bantahan GIC, langkah OJK): PRS −4,6.** Media lebih positif (H +26,1) karena bingkai kedaulatan dan tindakan regulator. MAS harian tertinggi 21/10 (+43,4).",
                                "**Narasi dominan:** (1) konspirasi Singapura/GIC; (2) Haji Isam/BYAN disalahkan lalu dibela oleh tagar terkoordinasi; (3) “rakyat tidak main saham”; (4) ejekan terhadap “tidak takut”; (5) seruan mundur; (6) slogan kedaulatan."]),
          {"t": "quote", "text": "KATANYA MAU INVESTOR PERCAYA, TAPI KALAU PIDATO DIA SEAKAN-AKAN GAK BUTUH ASING", "by": "Komentar TikTok, kode K"},
          {"t": "quote", "text": "kalau dah urusan harkat dan martabat bangsa....gw ikutan bela… merdeka !!!!", "by": "Komentar TikTok, kode P"},
          C("note", "**Sinyal amplifikasi.** (a) Video akun *investpemula08* (230 pengikut, 217,5 rb tayangan, 18 dari 20 komentar pro). Tanpa video ini C = −45,0. (b) 6 post X dikode B (akun 0 pengikut, tagar #HajiIsam #Byan #DaulatEnergi seragam). Indikasi koordinasi, bukan bukti."),
          P("SMAS proxy (arah agenda konten TikTok berbobot tayangan): +7,7 → shrink +6,0 (n=36 video, 9,27 juta tayangan). BAKOM belum memiliki rumus resmi untuk SMAS.")])]}

page9 = {"type": "t_section", "no": "06", "label": "DAMPAK KE PTS PRESIDEN", "title": "Dampak ke PTS Presiden (Kepercayaan/Kepuasan Publik)", "blocks": [
    C("accent", "**Asumsi:** “PTS Presiden” kami tafsirkan sebagai tingkat kepercayaan/kepuasan publik terhadap Presiden Prabowo (approval). Jika yang dimaksud indikator internal lain, bagian ini perlu disesuaikan. **Semua survei yang tersedia dilakukan sebelum 15/10/2026**, sehingga dampak guncangan Oktober belum terukur dan analisis di bawah bersifat **indikatif**."),
    CH("lines", "Kepuasan terhadap kinerja Presiden (survei publik) dan garis peristiwa MSCI E1–E6 ^57,58,59,60^.",
       x=["Okt 25", "Nov", "Des", "Jan 26", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt 26", "Nov"],
       series=[{"name": "SMRC", "values": [None, 81.2, None, None, None, 66.4, None, None, None, 51.1, None, None, None], "color": "red", "points": True, "connect": True},
               {"name": "Indikator", "values": [77.7, None, None, 79.9, None, None, None, None, None, None, None, None, None], "color": "blue", "points": True, "connect": True},
               {"name": "Lab. Suara Indonesia", "values": [None] * 9 + [78.7, None, None, None], "color": "gold", "points": True},
               {"name": "Parameter Politik Indonesia", "values": [None] * 12 + [65.2], "color": "green", "points": True}],
       events=[{"i": 3.9, "label": "E1"}, {"i": 6.7, "label": "E2"}, {"i": 7.4, "label": "E3"}, {"i": 8.8, "label": "E4"}, {"i": 10.4, "label": "E5"}, {"i": 12.5, "label": "E6"}],
       y=[40, 90], height=200, legend="inside", value_labels=True),
    COLS([1, 1],
         [T(["Lembaga", "Periode lapangan", "% puas", "Src"],
            [["Indikator", "Okt 2025", "77,7", "59"], ["SMRC", "Nov 2025", "81,2", "58"], ["Indikator", "15–21 Jan 2026 (pra-E1)", "79,9", "59"], ["SMRC", "Mar 2026", "66,4", "58"],
             ["SMRC", "5–19 Jul 2026 (n=749, ±3,7)", "**51,1**", "58"], ["Lab. Suara Indonesia*", "21–28 Jul 2026", "78,7", "60"], ["Parameter Politik Indonesia", "26/9–6/10/2026 (n=1.200)", "**65,2**", "57"]],
            [0.36, 0.38, 0.14, 0.12]),
          P("*“LSI” di sini adalah Laboratorium Suara Indonesia, bukan Lembaga Survei Indonesia. Survei antar-lembaga berbeda metode dan tidak dapat dibandingkan langsung.")],
         [B("Penilaian indikatif", ["**Tren sebelum guncangan sudah menurun:** SMRC −30 poin dalam 9 bulan, terutama karena penilaian ekonomi dan penegakan hukum. Episode MSCI Jan–Feb jatuh tepat di periode ini, tetapi survei tidak mengisolasi efeknya.",
                                     "**Guncangan Oktober menyentuh “kompetensi ekonomi”**, dimensi yang paling rapuh. PRS −16,3 dan komentar C −34 menunjukkan tekanan ke bawah.",
                                     "**Penyangga:** bingkai kedaulatan efektif di media (MAS 21/10 +43,4) dan di sebagian basis pendukung. Investor ritel saham hanya segmen kecil dari pemilih.",
                                     "**Perkiraan arah:** tekanan negatif moderat pada survei November/Desember, terutama di kelompok urban, berpendidikan, dan kelas menengah. Besarannya belum dapat diestimasi dan perlu survei pasca-guncangan."]),
          C("dark", "**Risiko terbesar bagi PTS** bukan keputusan MSCI itu sendiri, melainkan kesan pemerintah tidak kompak (Presiden menantang, teknokrat mengakui) dan dampak lanjutan ke rupiah dan harga.")])]}

NET = {"center": "MSCI Inc.", "groups": [
    {"name": "Regulator & pemerintah Indonesia", "color": "navy", "nodes": ["OJK", "BEI/IDX", "KSEI", "Presiden Prabowo", "Danantara", "Kemenkeu", "BI", "DEN"]},
    {"name": "Emiten / konstituen", "color": "gold", "nodes": ["9 konstituen MSCI Indonesia", "BREN", "DSSA", "CUAN", "AMMN", "TPIA"]},
    {"name": "Asia Tenggara", "color": "teal", "nodes": ["Singapura (DM)", "GIC/Temasek", "Malaysia", "Thailand", "Bangkok (pertemuan)"]},
    {"name": "Pemegang saham & ETF", "color": "blue", "nodes": ["BlackRock (7,5%)", "Vanguard", "State Street", "iShares EIDO", "ETF berlisensi MSCI US$2,9 T AUM"]},
    {"name": "Investor & bank", "color": "red", "nodes": ["Investor institusi (konsultasi)", "UBS", "Goldman Sachs", "FTSE Russell"]}]}
page10 = {"type": "t_section", "no": "07", "label": "ANALISIS JARINGAN", "title": "Analisis Jaringan MSCI: Indonesia, Asia Tenggara, Global", "blocks": [
    P("Jaringan aktor terdokumentasi (relasi: regulasi, kepemilikan, konsultasi, tudingan, bantahan, arus dana). Disusun dari sumber laporan ini, bukan peta lengkap."),
    CH("radial", None, network=NET, height=330),
    COLS([1, 1],
         [T(["Node", "Kelompok", "Degree", "Betweenness"],
            [["**MSCI Inc.**", "core", "0,74", "0,92"], ["9 konstituen MSCI Indonesia", "idx", "0,14", "0,13"], ["Danantara", "idg", "0,12", "0,07"], ["Presiden Prabowo", "idg", "0,12", "0,10"],
             ["Investor institusi (konsultasi)", "sell", "0,10", "0,09"], ["BEI/IDX", "idg", "0,10", "0,00"], ["BlackRock (7,5%)", "own", "0,07", "0,04"], ["iShares EIDO", "etf", "0,07", "0,01"],
             ["ETF berlisensi MSCI US$2,9 T AUM", "etf", "0,07", "0,04"], ["Singapura (DM)", "sea", "0,07", "0,00"]], [0.48, 0.18, 0.15, 0.19])],
         [B(None, ["**Lapis Indonesia:** MSCI berinteraksi langsung dengan OJK, BEI, dan KSEI (konsultasi, data free float). Presiden, Danantara, Kemenkeu, dan BI berada satu langkah di belakang regulator. Emiten konglomerasi (BREN, DSSA, CUAN, AMMN, TPIA) menjadi objek kebijakan lewat penghapusan indeks dan sanksi.",
                   "**Lapis Asia Tenggara:** Singapura muncul sebagai simpul narasi (tudingan GIC/Temasek, dibantah) sekaligus pusat operasional regional MSCI. Pertemuan pemerintah–Danantara–MSCI berlangsung di Bangkok ^19^. Malaysia dan Thailand adalah pesaing alokasi dana EM ASEAN.",
                   "**Lapis global:** pemegang saham MSCI (BlackRock, Vanguard, State Street) sekaligus penerbit ETF yang mengikuti indeks MSCI, termasuk EIDO (iShares/BlackRock). Bank (UBS, Goldman) menjadi saluran informasi investor. FTSE Russell bergerak paralel.",
                   "**MSCI adalah broker struktural** (betweenness 0,92): hampir semua jalur antara regulator Indonesia dan investor global melewatinya."])])]}

page11 = {"type": "t_section", "no": "08", "label": "SIAPA DI BELAKANG MSCI", "title": "Siapa di Belakang MSCI? Fakta vs Spekulasi", "blocks": [COLS([1, 1],
    [CH("hbars", "Pemegang saham institusional terbesar MSCI Inc. (13F, 30/6/2026). Kepemilikan institusional 92,4% ^55^.", title="Pemegang 13F terbesar MSCI Inc. (30/6/2026)",
        rows=[{"label": l, "value": v, "tone": t} for l, v, t in [("BlackRock", 7.51, "strong"), ("Vanguard Capital Mgmt", 6.38, "strong"), ("Vanguard Portfolio Mgmt", 5.72, "strong"), ("BAMCO (Baron)", 4.41, "light"),
                                                                  ("State Street", 4.39, "strong"), ("Morgan Stanley", 2.92, "red"), ("T. Rowe Price", 2.82, "light"), ("Geode Capital", 2.68, "strong"),
                                                                  ("Viking Global", 1.59, "light"), ("Principal Financial", 1.55, "light"), ("Norges Bank", 1.18, "light")]], x=[0, 8], unit="%", height=230),
     B("Dewan direksi (calon RUPS 2026)", ["Henry A. Fernandez (Chairman & CEO), Robert G. Ashe, Robin Matlock, Jacques Perold, Sandy Rattray, Linda Riefler, Michelle Seitz, Marcus Smith, Rajat Taneja, Paula Volent, June Yang ^54^."]),
     B("Warisan Morgan Stanley", ["Morgan Stanley memegang MSCI hingga pelepasan penuh pada 2009. Kini Morgan Stanley hanya salah satu pemegang 13F (2,92%) tanpa kendali ^53,55^."])],
    [T(["Klaim", "Status", "Catatan"],
       [["MSCI dimiliki manajer aset besar AS", "FAKTA", "BlackRock 7,5%, Vanguard ~12,1% (2 entitas), State Street 4,4%. Pola umum saham S&P 500, bukan kendali."],
        ["MSCI mendapat untung dari indeks", "FAKTA", "Pendapatan Indeks US$1,79 miliar (FY2025) berasal dari lisensi dan langganan, termasuk biaya berbasis AUM ETF."],
        ["Pemegang saham mengarahkan keputusan klasifikasi", "TIDAK TERBUKTI", "Klasifikasi diputuskan lewat konsultasi publik dan komite indeks MSCI. Tidak ada bukti intervensi pemegang saham."],
        ["GIC/Temasek menekan MSCI", "DIBANTAH", "Tudingan M. Lutfi. GIC dan Temasek membantah (“*patently untrue*”) ^27,28^."],
        ["Akuisisi BYAN oleh Haji Isam memicu MSCI", "TIDAK TERBUKTI", "Opini media/analis ^50^. Dokumen MSCI tidak menyebut BYAN; MSCI menyoroti HSC dan konsentrasi kepemilikan secara umum ^2^."],
        ["Investor global “bersekongkol” menjatuhkan IHSG", "SPEKULASI", "Narasi media sosial. Justru investor menekan MSCI agar menjelaskan langkahnya ^24^."],
        ["Ada kepentingan geopolitik", "TERBUKA", "Dibahas akademisi (UMY), tanpa bukti dokumenter [belum terverifikasi]."]],
       [0.32, 0.22, 0.46], status=1),
     C("dark", "**Kesimpulan:** “Di belakang MSCI” secara faktual adalah **kepemilikan institusional yang tersebar** dan **klien investor** (manajer aset, dana pensiun, dana kekayaan negara) yang membayar MSCI untuk standar investabilitas. Kepentingan mereka adalah pasar yang bisa dibeli dan dijual secara adil, bukan menjatuhkan negara tertentu. Klaim konspirasi **tidak didukung bukti**.")])]}

page12 = {"type": "t_section", "no": "09", "label": "KESIMPULAN & REKOMENDASI", "title": "Kesimpulan dan Rekomendasi", "blocks": [
    {"t": "cards", "title": None, "grid": 3, "accent": True, "items": [
        {"title": "1. Masalahnya tata kelola pasar", "text": "MSCI konsisten selama sembilan bulan: free float, transparansi kepemilikan, dan penegakan HSC. Reformasi regulasi sudah berjalan, tetapi penegakan dan rekam jejak belum meyakinkan."},
        {"title": "2. Dampak finansial besar, riil moderat", "text": "Kapitalisasi MSCI Indonesia −55%, IHSG −37,8% YTD, jual bersih asing Rp94,87 T. IKK turun tetapi masih optimis, dan PMA tetap tumbuh."},
        {"title": "3. Risiko politik dari dua suara", "text": "Bingkai “tidak takut” efektif di media, tetapi publik daring cenderung kontra (PRS −16,3) dan investor membaca inkonsistensi."}]},
    COLS([1, 1],
         [{"t": "numbered", "title": "Untuk Bakom / komunikasi pemerintah", "items": [
             "**Satu pintu, satu narasi:** “Reformasi pasar modal untuk melindungi investor Indonesia”. Hindari bingkai konfrontasi dengan MSCI atau negara tetangga.",
             "**Selaraskan Presiden dan teknokrat:** pesan Presiden berikutnya sebaiknya menegaskan dukungan pada penegakan OJK, misalnya “tidak takut, karena kita bersih-bersih”.",
             "**Jangan mengamplifikasi konspirasi** (GIC/Temasek, BYAN). Hindari buzzer, karena pola amplifikasi terkoordinasi mudah terdeteksi dan merusak kredibilitas.",
             "**Bahasa rakyat:** jelaskan kaitan pasar modal dengan dana pensiun, BPJS, dan rupiah, untuk menjawab narasi “rakyat tidak main saham”.",
             "**Pantau harian** PRS, MAS, dan Viral Meter hingga keputusan Juni 2027, serta luruskan hoaks kurs (mis. “Rp20.000”)."]}],
         [{"t": "numbered", "title": "Untuk OJK / BEI / KSEI", "items": [
             "**Tanggapan konsultasi berbasis data** sebelum 30/4/2027: daftar kasus HSC yang ditindak, denda yang dibayar, dan data free float terverifikasi.",
             "**Data terbuka bulanan:** kepemilikan ≥1% dan free float per emiten dalam format yang dapat diverifikasi MSCI.",
             "**Penegakan yang terlihat:** percepat kasus BREN/DSSA/CUAN dan HSC lainnya, dengan tenggat dan sanksi yang jelas.",
             "**Saluran rutin dengan MSCI dan FTSE**, agar tidak ada lagi “tidak menerima peringatan”.",
             "**Demutualisasi BEI** dan perlindungan investor ritel dengan peta jalan yang dipublikasikan."]},
          C("dark", "**Skenario hingga 30/6/2027:** (a) tetap EM bila penegakan terbukti; (b) Frontier sebagai kompromi; (c) Standalone bila tidak ada kemajuan. Preseden media menunjukkan peluang selamat kecil ^42,69^ [belum terverifikasi].")])]}

SOURCES = json.loads(Path(os.path.join(HERE, "topik_sources.json")).read_text(encoding="utf-8"))
page13 = {"type": "t_section", "no": "10", "label": "METODOLOGI & SUMBER", "title": "Metodologi, Keterbatasan, dan Sumber", "blocks": [
    COLS([1.25, 1],
         [B("Alur data", ["**Pasar:** harga harian Yahoo Finance (yfinance) 1/6/2025–23/10/2026. Enam titik outlier USD/IDR (deviasi >1,5% dari median 7 hari) dibuang. Event study memakai model pasar EIDO vs EEM dengan estimasi [−120,−21].",
                          "**Riil:** IKK BI, investasi BKPM, korelasi bulanan n=9 (indikatif).",
                          "**Media:** Google News RSS (11 kueri × ID/EN). Judul unik dikode P/K/N/I/B terhadap pemerintah, lalu dibobot tier (Nasional/Asing 1,0; Daerah 0,75; Publik 0,5).",
                          "**Sosial:** X API (117 post, hitungan 7 hari), TikTok via Apify (36 video, 300 komentar), dikode manual. PRS, MAS, dan Viral Meter mengikuti metode BAKOM DAILY; SMAS memakai proxy."]) | {"small": True}],
         [C("dark", "**Keterbatasan:** hitungan X hanya 7 hari (puncak 15–17/10 tidak tercakup); IG/YouTube tidak di-scrape; belum ada survei approval pasca-15/10; yield SBN berupa angka titik; tidak ada seri arus asing harian resmi; jaringan SNA disusun dari sumber laporan, bukan data relasional lengkap.") | {"small": True}]),
    {"t": "sources", "title": "Sumber", "items": SOURCES}]}

PAGES = [page1, page2, page3, page4, page5, page6, page7, page8, page9, page10, page11, page12, page13]
data = {"kind": "topik", "date": "2026-10-24", "date_label": "24 Oktober 2026", "data_as_of": "24 Okt 2026",
        "classification": "DOKUMEN KERJA", "title": "Analisis Topik", "short_title": "MSCI & Indonesia",
        "params": {"request": "Analisis kebijakan MSCI vs Indonesia: kronologi, aktor, dampak, jaringan"},
        "pages": PAGES}
Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False, indent=1))
print(len(PAGES), "pages")
