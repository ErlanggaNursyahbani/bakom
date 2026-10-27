"""Writes pipeline/tests/fixtures/reports/media_v2_26okt.json: the 26 Okt 2026 Media Summary v2 reference,
transcribed (text verbatim; bar splits on p3 read off the chart). Built page by page; see PAGES at the bottom."""
import json
import re
import sys
from pathlib import Path

READ = ("Cara membaca: PRS (Public Reaction Score) = reaksi publik dari komentar warga, judul unggahan, dan judul berita; "
        "MAS (Media Agenda Score) = intensi redaksi pada judul berita, berbobot jenis media. Keduanya −100 kontra s.d. +100 pro pemerintah.")


def H(eyebrow, title, icon):
    return {"eyebrow": eyebrow, "title": title, "icon": icon}


p2 = {"type": "ringkasan_eksekutif", "ref_page": 2,
      "header": H("RINGKASAN EKSEKUTIF", "Media cenderung berimbang; publik kontra di 15 dari 19 isu: korupsi, harga pangan, dan MBG paling kritis, kabar \"BPJS dihapus\" memicu kecemasan", "lightbulb"),
      "intro": None,
      "lede": "Edisi ini memperluas cakupan dari 12 klaster menjadi 19 isu pemerintah. Dalam 48 jam terakhir (24 Okt pagi – 26 Okt pagi), 2.283 judul berita daring dinilai: 24,1% pro pemerintah, 60,4% netral, dan 15,5% kontra. Media Agenda Score (MAS) +7,8, lebih rendah dari edisi pagi (+10,6) karena judul tambahan soal kekeringan, harga pangan, korupsi, dan kesehatan lebih kritis. Reaksi publik lebih kritis: Public Reaction Score (PRS) negatif di 15 dari 19 isu utama, terendah −41,1 (korupsi). Judul pro ditopang survei IPO (66% puas kinerja Presiden), program 3 juta rumah (1,79 juta unit), setahun Sekolah Rakyat, bantahan isu pertemuan Dubes Singapura, dan pengungkapan 1,16 ton ketamin. Kritik menumpuk pada ijazah Wapres, kekurangan MBG, kabut asap, harga cabai, krisis air bersih, dan seruan BEM UI untuk aksi 28 Oktober. Di media sosial beredar kabar \"BPJS dihapus\" (satu video sekitar 334 ribu tayang) yang memicu komentar cemas; belum ada berita maupun klarifikasi resmi yang membahasnya.",
      "temuan_kunci": [
          {"label": "Reaksi publik", "text": "PRS paling kontra ada di korupsi (−41,1), harga pangan (−39,7*), MBG (−38,9*), karhutla (−30,0*). Sebaliknya Sekolah Rakyat (PRS +32,7), RI–Singapura (+18,7), dan 3 juta rumah (+13,5*) positif: warga membela program dan mendukung pemangkasan ekspor gas. Kesehatan berbalik kontra (−10,7) setelah komentar atas kabar \"BPJS dihapus\" masuk hitungan: warga cemas dan menolak bila BPJS dihapus."},
          {"label": "Isu", "text": "IHSG, MSCI & Rupiah (11,9%) paling banyak diberitakan, disusul BBM & Hilirisasi (9,9%), Sidang Kabinet & 2 Tahun (8,1%), Karhutla & Kabut Asap (8,0%), dan Program MBG (7,2%)."},
          {"label": "Linimasa", "text": "MAS harian turun dari +11,5 pada 19 Okt ke titik terendah +2,8 pada 23 Okt, lalu naik ke +6,6 pada 24 Okt dan +12,6 pada 25 Okt; pagi 26 Okt +23,6 (berita masih sedikit)."},
          {"label": "Tokoh", "text": "Presiden paling sering disebut, dengan MAS cenderung pro (+11,9). Judul tentang Kapolri (+15,1) dan Mensos (+81,4) cenderung pro. Judul kontra paling melekat pada Wapres (−34,6), Menteri ATR/BPN (−43,1), Menhut (−28,3), dan Menteri HAM (−32,1) yang disorot survei kinerja dan spekulasi reshuffle."},
          {"label": "Media", "text": "MAS media publik (ANTARA, RRI, TVRI, InfoPublik) +22,9, media nasional swasta +5,0. KompasTV, Warta Ekonomi, Pikiran Rakyat, dan Tribunnews cenderung kontra; TVRI News, Rakyat Merdeka, Investortrust, Tirto, dan VIVA cenderung pro."},
      ],
      "arahan": {"title": "ARAHAN / REKOMENDASI BAKOM · 24–72 JAM", "note": "rincian per isu di halaman Rekomendasi", "items": [
          {"lead": "26 Okt, sebelum 12.00 WIB", "text": "Kabar \"BPJS dihapus\": minta BPJS Kesehatan dan Kemenkes menerbitkan satu klarifikasi singkat (status program, cara cek kepesertaan) sebelum kabar meluas.", "tail": "BPJS Kesehatan · Kemenkes · Bakom"},
          {"lead": "26 Okt, sebelum 12.00 WIB", "text": "Demo 28 Okt (BEM UI \"nol pencapaian\"): siapkan lembar capaian dua tahun per program dengan data, buka dialog dengan BEM, dan pastikan pengamanan persuasif.", "tail": "Kepala Bakom · Polri · Kemendikti"},
          {"lead": "26–27 Okt", "text": "Karhutla dan kekeringan: satu update harian berisi titik panas, luas terbakar (41.554 ha), penegakan hukum korporasi, dan distribusi air bersih.", "tail": "Menhut · BNPB · Menkes · Kapolri"},
          {"lead": "26–27 Okt", "text": "MBG: terjemahkan pengakuan Presiden menjadi daftar perbaikan MBG 2.0 yang terukur (SPPG disanksi, biaya korban ditanggung, hasil lab dibuka).", "tail": "Kepala BGN · BPOM · Pemda"},
          {"lead": "Sepekan", "text": "Harga pangan dan stimulus: kaitkan paket bansos, beras, dan diskon Nataru dengan harga cabai dan belanja harian warga; satu pintu jawaban soal reshuffle dari Istana.", "tail": "Menko Pangan · Bapanas · Mensesneg"},
      ]},
      "footnote": "Sumber: berita daring (portal berita) yang menyebut program atau isu pemerintah, 24–26 Okt 2026 (48 jam); PRS dihitung ulang dengan tambahan komentar video; * = indikatif. Judul perluasan 19 isu: 25 Okt 06.00 – 26 Okt 06.30 WIB. " + READ}

ISSUES = [  # label, neg, neu, pos (% judul), prs, prs_indicative, mas, porsi — p3, ordered by PRS
    ("Korupsi & Penegakan Hukum", 14, 75, 11, -41.1, False, -4.0, 6.6),
    ("Swasembada & Harga Pangan", 24, 34, 41, -39.7, True, 15.2, 3.8),
    ("Program MBG", 24, 64, 13, -38.9, True, -11.5, 7.2),
    ("Karhutla & Kabut Asap", 24, 63, 13, -30.0, True, -13.2, 8.0),
    ("Reshuffle & Kinerja Menteri", 26, 49, 26, -28.2, True, -2.0, 1.9),
    ("IHSG, MSCI & Rupiah", 8, 65, 26, -19.9, True, 17.3, 11.9),
    ("Kekeringan, Banjir & Longsor", 28, 55, 16, -19.7, True, -14.6, 4.0),
    ("Kopdes & Gaji ASN", 14, 61, 25, -16.8, True, 12.0, 3.9),
    ("Demo 2 Tahun & 28 Okt", 15, 77, 8, -16.4, True, -11.1, 0.6),
    ("Ijazah Wapres", 44, 50, 6, -13.6, True, -39.0, 5.7),
    ("Guru, Honorer & CPNS", 6, 76, 18, -11.1, False, 10.5, 0.7),
    ("BPJS & CKG", 8, 70, 22, -10.7, False, 12.8, 3.5),
    ("Sidang Kabinet & 2 Tahun", 13, 49, 38, -6.4, False, 23.7, 8.1),
    ("BBM & Hilirisasi", 8, 57, 35, -3.9, True, 26.5, 9.9),
    ("Stimulus & Kredit Rakyat", 11, 84, 5, -2.6, True, -6.7, 1.6),
    ("Narkoba & Judi Online", 20, 60, 20, 3.6, True, -0.3, 5.6),
    ("3 Juta Rumah", 0, 45, 55, 13.5, True, 53.8, 2.7),
    ("RI–Singapura (Dubes & Gas)", 6, 62, 32, 18.7, False, 26.7, 6.5),
    ("Sekolah Rakyat", 2, 63, 35, 32.7, False, 34.5, 4.3),
]

p3 = {"type": "peta_sentimen", "ref_page": 3,
      "header": H("PETA SKOR ISU", "Judul berita mayoritas netral, tetapi PRS (Public Reaction Score) negatif di 15 dari 19 isu; Sekolah Rakyat dan 3 juta rumah pro di keduanya, MBG dan karhutla kontra di keduanya", "pie"),
      "intro": None,
      "overall": {"title": "SECARA KESELURUHAN", "pos": 24.1, "neu": 60.4, "neg": 15.5, "score": 7.8, "center": "+7,8",
                  "score_caption": "Media Agenda Score",
                  "legend": {"pos": "Judul pro pemerintah", "neu": "Netral", "neg": "Judul kontra pemerintah"},
                  "bullets": ["Angka tengah lingkaran = Media Agenda Score (MAS) +7,8: arah judul berita menurut redaksi, dengan bobot media nasional/asing 1,0, daerah 0,75, dan media pemerintah 0,5. Peristiwa negatif yang ditulis datar dihitung netral.",
                              "Sekitar seperempat judul pro pemerintah, terutama program 3 juta rumah, Sekolah Rakyat, survei kepuasan, bantahan isu Dubes Singapura, dan pasokan BBM.",
                              "Judul kontra paling banyak memuat polemik ijazah Wapres, kekurangan dan keracunan MBG, kabut asap, krisis air bersih, serta harga cabai."]},
      "chart": {"title": "PRS (PUBLIC REACTION SCORE) DAN MAS (MEDIA AGENDA SCORE) PER ISU · urut dari PRS paling kontra",
                "headers": ["PRS\n(reaksi\npublik)", "MAS\n(judul\nberita)", "Porsi\nberita"],
                "legend": ["Judul kontra", "Netral", "Judul pro"],
                "rows": [{"label": l, "neg": n, "neu": u, "pos": p, "prs": prs, "prs_indicative": i, "mas": mas, "porsi": por}
                         for l, n, u, p, prs, i, mas, por in ISSUES]},
      "bullets": [],
      "reading_note": "Cara membaca: batang = porsi judul berita kontra (merah), netral (abu-abu), dan pro (hijau). Kolom PRS = reaksi publik isu tersebut; kolom MAS = intensi redaksi judul isu ini (48 jam). Harga pangan diberitakan cenderung pro (MAS +15,2) tetapi PRS −39,7*: klaim stok beras belum menjawab keluhan belanja harian. Korupsi (MAS −4,0, PRS −41,1), MBG (MAS −11,5, PRS −38,9*), dan karhutla kontra di keduanya, sehingga perlu respons paling cepat.",
      "footnote": "Sumber: berita daring 48 jam (24–26 Okt 2026); judul perluasan 19 isu dari 25 Okt 06.00 – 26 Okt 06.30 WIB. \"Isu lain\" tidak ditampilkan. * = indikatif (komentar warga masih sedikit). " + READ}

ROWS4 = [  # label, porsi, prs, prs_indicative, mas, narasi pro, narasi kritis
    ("IHSG, MSCI & Rupiah", 11.9, -19.9, True, 17.3, "IHSG +4,9% sepekan ke 5.439; kapitalisasi Rp9.583 T.", "Asing jual bersih Rp6,67 T; tata kelola Danantara disorot."),
    ("BBM & Hilirisasi", 9.9, -3.9, True, 26.5, "Stok BBM aman, Pertalite 16–18 hari; Pertamina tambah pasokan; hilirisasi melesat.", "Penyaluran ke SPBU belum lancar; mahasiswa Makassar soroti Menteri ESDM."),
    ("Sidang Kabinet & 2 Tahun", 8.1, -6.4, False, 23.7, "Survei IPO 66% puas Presiden; ekonomi 5,45%; investasi dua tahun Rp3.923 T.", "58% sulit penuhi kebutuhan pokok; rapor merah penegakan hukum."),
    ("Karhutla & Kabut Asap", 8.0, -30.0, True, -13.2, "243 orang dan 14 korporasi tersangka; hujan buatan, dry ice; kabut Palembang menipis.", "Palangka Raya darurat asap; ~3.000 penerbangan terganggu; asap ke Singapura."),
    ("Program MBG", 7.2, -38.9, True, -11.5, "MBG 2.0 perketat dapur; posyandu awasi; BPOM periksa 198 SPPG.", "Presiden akui banyak kekurangan; 432 korban Cirebon; 52% tidak puas (IPO)."),
    ("Korupsi & Penegakan Hukum", 6.6, -41.1, False, -4.0, "KPK tahan 7 tersangka BBPJN Sumut; sita aset kasus dana BNPB.", "Menteri ATR/BPN dua kali mangkir KPK; redefinisi korupsi ditolak."),
    ("RI–Singapura: Isu Dubes & Ekspor Gas", 6.5, 18.7, False, 26.7, "Isu pertemuan Dubes dibantah (\"100 persen fiktif\"); pemangkasan ekspor gas didukung warga.", "Isu campur tangan asing menyasar tokoh pengkritik; risiko investasi migas."),
    ("Ijazah Wapres", 5.7, -13.6, True, -39.0, "Wapres dukung santri kuasai teknologi digital.", "PKS–PDIP bahas ijazah di DPR; desakan mundur guru besar."),
    ("Narkoba & Judi Online", 5.6, 3.6, True, -0.3, "1,16 ton ketamin (Rp3,48 T) disita; DPR apresiasi.", "Peredaran besar menandakan jaringan masih kuat."),
    ("Sekolah Rakyat", 4.3, 32.7, False, 34.5, "Setahun SR, 100 gedung diresmikan; prestasi siswa; warga membela SR di media sosial.", "Dugaan penganiayaan siswa SR Jember; kehadiran kadet Unhan disorot."),
    ("Kekeringan, Banjir & Longsor", 4.0, -19.7, True, -14.6, "44,6 juta liter air bersih disalurkan di Jabar.", "Krisis air Klaten dan Tangsel; Sumut siaga cuaca ekstrem."),
    ("Kopdes & Gaji ASN", 3.9, -16.8, True, 12.0, "Gaji ASN tetap ke rekening; 259 gerai Gresik rampung; percontohan Banyuwangi.", "Risiko bagi UMKM; wacana gaji ASN via Kopdes ditolak; 91 KDKMP belum siap."),
    ("Swasembada & Harga Pangan", 3.8, -39.7, True, 15.2, "Stok beras rekor; swasembada 8 komoditas; 89,8% dukung swasembada.", "Cabai rawit ~Rp102 ribu/kg; daya beli turun; impor beras 7 juta ton."),
    ("Kesehatan: CKG & BPJS", 3.5, -10.7, False, 12.8, "93,7% dukung CKG; CKG 109 juta orang; menteri cek kesehatan menyeluruh.", "Kabar \"BPJS dihapus\" memicu kecemasan warga; pekerja informal belum tercover BPJS."),
    ("3 Juta Rumah", 2.7, 13.5, True, 53.8, "3 juta rumah capai 1,79 juta unit; BPHTB dan PBG rumah MBR gratis.", "Belum banyak judul kontra."),
    ("Reshuffle & Kinerja Menteri", 1.9, -28.2, True, -2.0, "Mentan Amran menteri terbaik versi survei IPO.", "Formappi desak evaluasi; Menhut dan Menteri HAM dinilai terburuk."),
    ("Stimulus & Kredit Rakyat", 1.6, -2.6, True, -6.7, "Kredit rakyat Rp400 T; beras untuk 33,2 juta penerima; Rp31,8 T bansos dan diskon Nataru.", "Bantuan belum dikaitkan dengan keluhan harga di lapangan."),
    ("Guru, Honorer & CPNS", 0.7, -11.1, False, 10.5, "Kesejahteraan guru diapresiasi.", "178 ribu guru honorer menanti kepastian; CPNS 2027 belum tentu tampung semua."),
    ("Demo 2 Tahun & 28 Okt", 0.6, -16.4, True, -11.1, "Belum ada judul pro yang menonjol.", "BEM UI: \"nol pencapaian\", ajak aksi 28 Okt; YLBHI kritik kekerasan aparat."),
    ("Isu lain", 3.5, None, False, 8.9, "Bakom satukan narasi pusat–daerah; pelatihan vokasi korban PHK.", "Ancaman PHK manufaktur."),
]
p4 = {"type": "analisis_klaster", "ref_page": 4,
      "header": H("ANALISIS PER ISU", "Sembilan belas isu: IHSG & rupiah dan BBM & hilirisasi paling banyak diberitakan; reaksi publik paling kontra di korupsi, harga pangan, MBG", "list"),
      "intro": "Isu disusun dari kata kunci judul berita (19 isu yang sama dengan Daily Brief Lite) lalu diperiksa sampel. Urutan menurut porsi pemberitaan 48 jam.",
      "columns": ["Isu", "Porsi", "PRS (reaksi publik)", "MAS (judul berita)", "Narasi pro utama", "Narasi kritis utama"],
      "clusters": [{"label": l, "porsi": po, "prs": prs, "prs_indicative": i, "mas": mas, "narasi_positif": a, "narasi_kritis": b}
                   for l, po, prs, i, mas, a, b in ROWS4],
      "footnote": "Sumber: berita daring 48 jam (24–26 Okt 2026); isi narasi diringkas dari judul dan isi berita, tautan di halaman Sumber. * = indikatif. " + READ}


DAYS10 = [("19 Okt", 320, 835, 145, 11.5), ("20 Okt", 310, 840, 180, 8.4), ("21 Okt", 280, 770, 160, 8.5), ("22 Okt", 225, 795, 170, 3.8),
          ("23 Okt", 215, 685, 170, 2.8), ("24 Okt", 165, 445, 115, 6.6), ("25 Okt", 165, 395, 80, 12.6), ("26 Okt (pagi)", 25, 25, 8, 23.6)]
p10 = {"type": "linimasa_7hari", "ref_page": 10,
       "header": H("LINIMASA 7 HARI", "MAS (Media Agenda Score) harian terendah pada 23 Okt, lalu naik pada 24–25 Okt seiring survei IPO, program rumah, dan data investasi", "clock"),
       "intro": "Jumlah judul berita per hari menurut intensi redaksi (batang) dan Media Agenda Score harian (garis), 19–26 Oktober 2026. 26 Okt hanya mencakup 00.00–06.15 WIB.",
       "chart": {"line_label": "Media Agenda Score (MAS) harian", "y_max": 1400, "y_step": 200,
                 "legend": {"pos": "Judul pro", "neu": "Netral", "neg": "Judul kontra"},
                 "days": [{"label": l, "pos": a, "neu": b, "neg": c, "score": m} for l, a, b, c, m in DAYS10]},
       "triggers_title": "PERISTIWA PEMICU",
       "triggers": [{"date": d, "text": t, "tag": g} for d, t, g in [
           ("19 Okt", "Jelang dua tahun: survei kepuasan dirilis; ratas karhutla di Istana.", "Survei"),
           ("20 Okt", "Genap dua tahun: demo mahasiswa di banyak kota; IHSG melonjak hampir 6%.", "Puncak"),
           ("21 Okt", "Sidang Kabinet Paripurna dua tahun; 103 siswa Cisarua diduga keracunan MBG; Kapolri: 243 orang dan 13 korporasi tersangka karhutla.", "Kabinet"),
           ("22 Okt", "Parlemen Malaysia kritik kabut asap; demo Unhas ricuh; Menteri ESDM ancam setop ekspor gas.", "Demo"),
           ("23 Okt", "Presiden akui kekurangan MBG; Kepala SPPG Cirebon dicopot; 150 guru besar desak Wapres mundur.", "MAS terendah"),
           ("24 Okt", "Survei IPO: 66% puas Presiden, 71% tidak puas Wapres; korban MBG Cirebon 432 orang; 1,16 ton ketamin; 3 juta rumah capai 1,79 juta unit.", "Survei"),
           ("25 Okt", "PKS dan PDIP bahas ijazah Wapres di DPR; isu pertemuan Dubes Singapura dibantah; ekspor gas dipangkas 31 BBTUD; krisis air Klaten; kabut asap ganggu hampir 3.000 penerbangan.", "MAS naik"),
           ("26 Okt pagi", "BEM UI sebut dua tahun \"nol pencapaian\" dan ajak aksi 28 Okt; survei IPO: 52% tidak puas MBG.", "Hari ini")]],
       "note": "Catatan: linimasa memakai korpus edisi pagi agar sebanding; judul perluasan 19 isu (25–26 Okt) tidak dihitung di sini. Data 19 Okt berasal dari korpus edisi 20 Okt, 20 Okt dari edisi 21 Okt, 21 Okt dari edisi 22 Okt, 22 Okt dari edisi 23 Okt, 23 Okt dari edisi 24 Okt, 24 Okt dari edisi 25 Okt, dan 25–26 Okt dari penelusuran baru, sehingga volume harian tidak sebanding secara mutlak. Gunakan grafik ini untuk melihat kapan isu muncul dan arah narasinya.",
       "footnote": "Sumber: berita daring 19–26 Okt 2026, hasil penelusuran mesin pencari berita. MAS harian = intensi redaksi judul berita hari itu, berbobot jenis media. " + READ}

# p11: values read off the reference's small multiples (estimates; the PDF prints them only as bars)
PANELS = [  # label, MAS 7 hari, y_max, [(pos, neu, neg) x 8 days], [(day index, trigger)]
    ("BPJS & CKG", 22.1, 100, [(22,27,2),(8,23,2),(8,23,0),(4,40,1),(8,31,2),(9,23,1),(7,20,3),(1,3,0)], []),
    ("RI–Singapura", -0.4, 60, [(0,0,0),(0,0,0),(0,5,2),(3,21,1),(0,8,1),(0,9,1),(4,22,3),(0,1,0)], [(3, "Ancam setop ekspor gas"), (6, "Kedubes: \"disinformasi\"")]),
    ("Karhutla & Kabut Asap", -14.8, 400, [(15,120,35),(15,80,40),(25,80,35),(10,70,40),(10,85,35),(5,55,25),(10,50,5),(2,5,2)], [(2, "243 orang + 13 korporasi"), (6, "~3.000 penerbangan")]),
    ("Sidang Kabinet & 2 Tahun", 22.9, 500, [(75,85,15),(75,120,25),(75,120,25),(40,70,25),(35,65,10),(35,35,10),(25,30,3),(0,0,0)], [(2, "Sidang Kabinet"), (5, "Survei IPO 66% puas")]),
    ("IHSG, MSCI & Rupiah", 9.0, 400, [(10,130,25),(30,130,10),(15,60,10),(25,135,10),(25,80,5),(25,65,2),(15,35,2),(0,3,0)], [(1, "IHSG naik hampir 6%")]),
    ("Ijazah Wapres", -27.0, 140, [(7,28,17),(5,22,25),(3,33,14),(3,35,22),(8,40,17),(3,23,15),(4,30,15),(0,3,2)], [(4, "Guru besar desak mundur"), (6, "PKS–PDIP bahas di DPR")]),
    ("BBM & Hilirisasi", 29.8, 400, [(75,95,8),(60,75,2),(30,45,3),(25,60,3),(30,55,3),(10,55,2),(25,35,2),(3,3,0)], []),
    ("Kekeringan, Banjir & Longsor", 0.0, 17.5, [(1,4,3),(1,6,1),(1,5,0),(1,2,0),(0,1,0),(1,2,0),(0,2,0),(0,0,0)], []),
    ("Kopdes & Gaji ASN", 12.3, 140, [(15,45,7),(17,43,5),(20,42,4),(12,38,4),(8,32,6),(10,17,8),(5,34,5),(2,0,0)], []),
    ("Sekolah Rakyat", 16.2, 175, [(12,55,0),(7,66,3),(9,50,2),(12,55,5),(9,34,1),(15,25,0),(14,24,1),(0,0,0)], []),
    ("Program MBG", -4.9, 350, [(20,70,10),(20,75,10),(30,115,20),(20,75,15),(25,60,50),(5,40,20),(5,30,10),(1,5,0)], [(2, "Keracunan Cisarua"), (4, "Presiden akui kekurangan")]),
    ("Korupsi & Hukum", 6.6, 400, [(20,75,8),(20,105,8),(45,110,20),(30,100,10),(15,75,8),(5,40,3),(3,20,5),(0,0,0)], []),
    ("Guru, Honorer & CPNS", 25.7, 8, [(0,0,0),(0,3,0),(0,0,0),(2,0,0),(1,0,0),(1,0,0),(0,3,1),(0,0,0)], []),
    ("Demo 2 Tahun & 28 Okt", -31.5, 175, [(0,38,8),(2,42,32),(3,20,10),(2,20,13),(0,20,10),(0,7,0),(0,1,0),(0,1,0)], []),
    ("Stimulus & Kredit Rakyat", 47.5, 15, [(3,4,0),(3,1,0),(1,3,0),(0,1,0),(5,0,0),(1,1,0),(0,1,1),(0,0,0)], []),
    ("Narkoba & Judi Online", 13.5, 120, [(5,8,1),(1,2,0),(1,3,0),(1,1,0),(12,45,3),(5,23,5),(5,10,1),(2,3,0)], [(4, "1,16 ton ketamin")]),
    ("Harga Pangan", 52.3, 70, [(17,13,2),(20,12,0),(15,5,2),(19,9,4),(10,9,3),(14,6,0),(7,6,0),(0,0,0)], []),
    ("3 Juta Rumah", 49.8, 70, [(0,9,0),(10,4,2),(0,10,0),(0,0,0),(0,0,0),(9,6,1),(20,11,0),(0,0,0)], [(5, "1,79 juta unit")]),
    ("Reshuffle & Menteri", 2.4, 50, [(11,10,3),(5,11,1),(0,9,5),(0,8,2),(0,6,2),(0,12,3),(7,8,4),(0,0,0)], [(6, "Spekulasi reshuffle")]),
]
p11 = {"type": "linimasa_per_klaster", "ref_page": 11,
       "header": H("LINIMASA PER ISU", "Sidang kabinet, korupsi, dan MBG memuncak 21 Okt; narkoba melonjak 23 Okt; isu RI–Singapura naik 22 dan 25 Okt; karhutla tinggi sepanjang pekan", "clock"),
       "intro": "Jumlah judul berita harian per isu: hijau = judul pro, abu-abu = netral, merah = judul kontra. Label emas menandai peristiwa pemicu.",
       "columns": 4, "x_labels": ["19", "20", "21", "22", "23", "24", "25", "26p"], "score_label": "MAS 7 hari",
       "panels": [{"label": l, "score_7d": m, "y_max": y, "series": [{"pos": a, "neu": b, "neg": c} for a, b, c in ser],
                   "annotations": [{"index": i, "text": t} for i, t in ann]} for l, m, y, ser, ann in PANELS],
       "footnote": "Sumber: berita daring 19–26 Okt 2026 (\"26p\" = 26 Okt pagi). Skala sumbu tiap panel berbeda; \"MAS 7 hari\" = Media Agenda Score isu selama 19–26 Okt; isu bervolume sangat kecil tetap ditampilkan. " + READ}

def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


# p12: node centres read off the 130 dpi reference (crop offset 40, 258 px; page 1076 x 1520 px)
pg = lambda x, y: (round((x + 40) / 1076, 3), round((y + 258) / 1520, 3))
TOKOH12 = [  # name, label, crop x, y, berita, MAS, initials
    ("Prabowo Subianto", "Prabowo Subianto", 497, 490, 290, 11.9, None),
    ("Sufmi Dasco Ahmad", "Sufmi Dasco Ahmad", 437, 135, 23, -8.2, None),
    ("Andi Amran Sulaiman", "Amran Sulaiman", 628, 150, 18, 28.1, None),
    ("Suyudi Ario Seto", "Suyudi Ario Seto", 262, 210, 64, 15.1, None),
    ("Raja Juli Antoni", "Raja Juli Antoni", 783, 270, 14, -28.3, None),
    ("Nusron Wahid", "Nusron Wahid", 152, 365, 14, -43.1, None),
    ("Suahasil Nazara", "Suahasil Nazara", 862, 435, 11, 30.0, None),
    ("Saifullah Yusuf", "Saifullah Yusuf", 133, 555, 17, 81.4, "SY"),
    ("Natalius Pigai", "Natalius Pigai", 843, 628, 8, -32.1, None),
    ("Bahlil Lahadalia", "Bahlil Lahadalia", 210, 730, 82, 8.8, None),
    ("Gibran Rakabuming Raka", "Gibran Rakabuming", 731, 770, 133, -34.6, None),
    ("Denny Indrayana", "Denny Indrayana", 366, 840, 5, -46.7, None),
    ("Joko Widodo", "Joko Widodo", 557, 860, 26, -35.2, None),
]
ISU12 = [  # label, crop x, y, berita, MAS
    ("Narkoba & Judi Online", 390, 310, 127, -0.3), ("RI–Singapura", 497, 282, 149, 26.7), ("Karhutla & Kabut Asap", 604, 310, 182, -13.2),
    ("Korupsi & Hukum", 312, 388, 150, -4.0), ("Sidang Kabinet & 2 Tahun", 682, 388, 186, 23.7), ("Program MBG", 284, 495, 165, -11.5),
    ("IHSG, MSCI & Rupiah", 710, 495, 271, 17.3), ("Sekolah Rakyat", 312, 602, 99, 34.5), ("Ijazah Wapres", 682, 602, 130, -39.0),
    ("Kopdes & Gaji ASN", 390, 680, 88, 12.0), ("Kekeringan, Banjir & Longsor", 497, 708, 92, -14.6), ("BBM & Hilirisasi", 604, 680, 226, 26.5),
]
EDGES12 = [  # tokoh, isu, weight (line thickness read off the reference)
    *[("Prabowo Subianto", i, w) for i, w in [("Sidang Kabinet & 2 Tahun", 5), ("IHSG, MSCI & Rupiah", 3), ("Program MBG", 3), ("BBM & Hilirisasi", 3),
      ("Ijazah Wapres", 3), ("Korupsi & Hukum", 2), ("Narkoba & Judi Online", 2), ("RI–Singapura", 2), ("Karhutla & Kabut Asap", 2),
      ("Kopdes & Gaji ASN", 2), ("Sekolah Rakyat", 2), ("Kekeringan, Banjir & Longsor", 2)]],
    ("Sufmi Dasco Ahmad", "Narkoba & Judi Online", 3), ("Sufmi Dasco Ahmad", "Karhutla & Kabut Asap", 1),
    ("Andi Amran Sulaiman", "Sidang Kabinet & 2 Tahun", 1), ("Suyudi Ario Seto", "Narkoba & Judi Online", 4), ("Suyudi Ario Seto", "Korupsi & Hukum", 2),
    ("Suyudi Ario Seto", "RI–Singapura", 1), ("Raja Juli Antoni", "Sidang Kabinet & 2 Tahun", 1), ("Nusron Wahid", "Korupsi & Hukum", 1),
    ("Suahasil Nazara", "Sidang Kabinet & 2 Tahun", 1), ("Suahasil Nazara", "IHSG, MSCI & Rupiah", 1), ("Saifullah Yusuf", "Sekolah Rakyat", 2),
    ("Saifullah Yusuf", "Program MBG", 1), ("Natalius Pigai", "Sidang Kabinet & 2 Tahun", 1), ("Bahlil Lahadalia", "BBM & Hilirisasi", 4),
    ("Bahlil Lahadalia", "RI–Singapura", 3), ("Bahlil Lahadalia", "Kopdes & Gaji ASN", 1), ("Gibran Rakabuming Raka", "Ijazah Wapres", 4),
    ("Gibran Rakabuming Raka", "Sidang Kabinet & 2 Tahun", 1), ("Denny Indrayana", "Ijazah Wapres", 1), ("Joko Widodo", "Ijazah Wapres", 3),
    ("Joko Widodo", "BBM & Hilirisasi", 1),
]
tone = lambda v: "pos" if v >= 20 else ("neg" if v <= -10 else "neu")
mas_of = {n: m for n, _, _, _, _, m, _ in TOKOH12}
p12 = {"type": "peta_tokoh", "ref_page": 12,
       "header": H("PETA TOKOH", "Presiden menjadi simpul hampir semua isu; judul tentang Kapolri dan Mensos cenderung pro, Wapres serta menteri bernilai rendah di survei cenderung kontra", "users"),
       "intro": "Garis menghubungkan tokoh dengan isu tempat ia disebut (12 isu terbesar); garis makin tebal bila makin sering. Warna bingkai tokoh dan lingkaran isu mengikuti MAS: hijau = judul cenderung pro (+20 ke atas), abu-abu = berimbang, merah = cenderung kontra (−10 ke bawah).",
       "network": {"cluster_value": "count",
                   "nodes": [{"id": slug(n), "kind": "tokoh", "name": n, "label": lab, "sublabel": None, "count": c, "value": None, "score": m,
                              "initials": ini, "x": pg(x, y)[0], "y": pg(x, y)[1], "hub": n == "Prabowo Subianto"} for n, lab, x, y, c, m, ini in TOKOH12]
                            + [{"id": "k-" + slug(l), "kind": "klaster", "name": l, "label": l, "sublabel": None, "count": None, "value": c, "score": m,
                                "initials": None, "x": pg(x, y)[0], "y": pg(x, y)[1], "hub": False} for l, x, y, c, m in ISU12],
                   "edges": [{"source": slug(t), "target": "k-" + slug(i), "weight": w, "tone": tone(mas_of[t])} for t, i, w in EDGES12]},
       "footnote": "Sumber: berita daring 48 jam. MAS tokoh = intensi redaksi judul berita yang menyebut nama tokoh, bukan sikap tokoh itu sendiri. Foto: Wikimedia Commons (kredit di halaman Sumber); inisial = foto tidak tersedia."}

CARDS13 = [  # name, role, MAS, berita, note
    ("Prabowo Subianto", "Presiden RI", 11.9, 290, "Survei IPO 66% puas; akui MBG banyak kekurangan; ekonomi 5,45%; target kredit rakyat Rp400 T."),
    ("Gibran Rakabuming Raka", "Wakil Presiden RI", -34.6, 133, "PKS–PDIP bahas ijazah di DPR; desakan mundur guru besar; dukung santri digital."),
    ("Bahlil Lahadalia", "Menteri ESDM / Ketum Golkar", 8.8, 82, "Stok BBM aman, Pertalite 16–18 hari; pangkas ekspor gas ke Singapura 31 BBTUD."),
    ("Suyudi Ario Seto", "Kapolri", 15.1, 64, "Ungkap 1,16 ton ketamin (Rp3,48 T) dan lab sabu Aceh; korporasi karhutla tersangka."),
    ("Joko Widodo", "Presiden ke-7 RI", -35.2, 26, "Sebut polemik ijazah Wapres \"operasi politik\"."),
    ("Sufmi Dasco Ahmad", "Wakil Ketua DPR", -8.2, 23, "Apresiasi pengungkapan 1,16 ton ketamin oleh Polri."),
    ("Andi Amran Sulaiman", "Menteri Pertanian", 28.1, 18, "Menteri berkinerja terbaik versi survei IPO; stok beras rekor."),
    ("Saifullah Yusuf", "Menteri Sosial", 81.4, 17, "Setahun Sekolah Rakyat, 100 gedung diresmikan; peluang bansos warga terdampak asap."),
    ("Raja Juli Antoni", "Menteri Kehutanan", -28.3, 14, "Menteri berkinerja terburuk versi survei IPO; diusulkan diganti di tengah karhutla."),
    ("Nusron Wahid", "Menteri ATR/BPN", -43.1, 14, "Dua kali tak penuhi panggilan KPK; pengamat usul diganti."),
    ("Suahasil Nazara", "Menteri Keuangan", 30.0, 11, "Gaji ASN tetap ke rekening, bukan lewat Kopdes."),
    ("Natalius Pigai", "Menteri HAM", -32.1, 8, "Masuk daftar menteri berkinerja terburuk (IPO, Matriks Politik)."),
    ("Denny Indrayana", "Pakar hukum tata negara", -46.7, 5, "Kritik terkait isu ijazah dan konstitusi."),
]
p13 = {"type": "tokoh_rincian", "ref_page": 13,
       "header": H("PETA TOKOH (RINCIAN)", "Pejabat yang membawa penegakan hukum, bansos, dan investasi diberitakan pro; survei kinerja menteri dan polemik ijazah membuat judul kontra", "users"),
       "intro": None, "score_label": "MAS",
       "cards": [{"name": n, "role": r, "score": m, "count": c, "note": t, "kind": "tokoh", "initials": "SY" if n == "Saifullah Yusuf" else None} for n, r, m, c, t in CARDS13],
       "footnote": "Angka MAS = Media Agenda Score judul berita yang menyebut tokoh (48 jam). Jabatan sesuai pemberitaan. Inisial = foto tidak tersedia. " + READ}

# p14: page px at 130 dpi (1076 x 1520) -> 0..1 of the page
pp = lambda x, y: (round(x / 1076, 3), round(y / 1520, 3))
T14 = [  # id, label, photo name (None = initials), initials, x, y, MAS 3 bulan
    ("seskab", "Seskab", "Teddy Indra Wijaya", None, 453, 547, 12.2), ("kepala-bakom", "Kepala Bakom", None, "KB", 621, 547, 1.8),
    ("mensesneg", "Mensesneg", None, "MSN", 299, 598, 13.3), ("menteri-atr", "Menteri ATR/BPN", "Nusron Wahid", None, 775, 598, 1.4),
    ("menkop", "Menkop", None, "MKP", 186, 690, 23.0), ("kapolri", "Kapolri", None, "KP", 888, 690, 17.8),
    ("menteri-esdm", "Menteri ESDM", "Bahlil Lahadalia", None, 134, 808, 13.6), ("menhut", "Menhut", "Raja Juli Antoni", None, 940, 808, 5.6),
    ("mentan", "Mentan", "Andi Amran Sulaiman", None, 152, 932, 25.3), ("wapres", "Wapres", "Gibran Rakabuming Raka", None, 922, 932, -15.5),
    ("ceo-danantara", "CEO Danantara", "Rosan Roeslani", None, 236, 1041, 14.9), ("kepala-bgn", "Kepala BGN", None, "BGN", 838, 1041, 2.5),
    ("menkeu", "Menkeu", None, "MK", 372, 1114, 16.0), ("menkes", "Menkes", "Budi Gunadi Sadikin", None, 701, 1114, 3.5),
    ("mensos", "Mensos", None, "MS", 537, 1140, 18.1), ("presiden", "Presiden", "Prabowo Subianto", None, 537, 840, 14.7),
]
K14 = [  # id, label, x, y, MAS klaster
    ("istana", "Presiden, Istana & Kabinet", 537, 658, 3.3), ("kopdes", "Kopdes Merah Putih", 436, 676, 23.9),
    ("evaluasi", "Evaluasi 2 Tahun & Survei", 638, 676, 29.4), ("pangan", "Pangan & Swasembada", 356, 727, 25.6),
    ("korupsi", "Korupsi & Penegakan Hukum", 718, 727, 9.1), ("bbm", "BBM & Energi", 311, 800, 16.7),
    ("karhutla", "Karhutla & Bencana", 763, 800, 13.7), ("hilirisasi", "Hilirisasi & Investasi", 318, 881, 34.5),
    ("ijazah", "Wapres Gibran", 763, 881, -17.6), ("ihsg", "IHSG, MSCI & Danantara", 356, 953, 3.2),
    ("mbg", "Makan Bergizi Gratis", 718, 953, 3.5), ("fiskal", "Fiskal & Ekonomi", 436, 1004, 18.3),
    ("layanan", "Layanan Dasar (SR, CKG, Rumah)", 638, 1004, 8.6), ("bansos", "Bansos & Perlindungan Sosial", 537, 1022, 22.8),
]
E14 = [("presiden", k, w, t) for k, w, t in [("istana", 4, "neu"), ("evaluasi", 2, "pos"), ("korupsi", 2, "neu"), ("karhutla", 2, "neu"), ("mbg", 2, "neu"),
       ("fiskal", 2, "neu"), ("layanan", 2, "neu"), ("bansos", 1, "pos"), ("pangan", 1, "pos"), ("bbm", 1, "neu"), ("kopdes", 1, "pos"),
       ("hilirisasi", 1, "pos"), ("ihsg", 1, "neu"), ("ijazah", 1, "neg")]] + [
    ("seskab", "istana", 4, "neu"), ("seskab", "evaluasi", 2, "pos"), ("seskab", "karhutla", 2, "neu"), ("kepala-bakom", "istana", 2, "neu"),
    ("kepala-bakom", "evaluasi", 2, "pos"), ("mensesneg", "istana", 4, "neu"), ("mensesneg", "karhutla", 1, "neu"), ("menteri-atr", "korupsi", 4, "neu"),
    ("menkop", "kopdes", 5, "pos"), ("kapolri", "korupsi", 4, "neu"), ("kapolri", "karhutla", 1, "neu"), ("menteri-esdm", "bbm", 5, "neu"),
    ("menteri-esdm", "hilirisasi", 2, "pos"), ("menhut", "karhutla", 5, "neu"), ("menhut", "korupsi", 1, "neg"), ("mentan", "pangan", 6, "pos"),
    ("wapres", "ijazah", 6, "neg"), ("ceo-danantara", "ihsg", 3, "neu"), ("kepala-bgn", "mbg", 4, "neu"), ("menkeu", "fiskal", 4, "neu"),
    ("menkeu", "ihsg", 1, "neu"), ("menkes", "layanan", 4, "neu"), ("menkes", "karhutla", 1, "neu"), ("mensos", "bansos", 4, "neu"),
    ("mensos", "layanan", 2, "neu")]
p14 = {"type": "peta_tokoh", "ref_page": 14,
       "header": H("PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026", "Tiga bulan terakhir Presiden tetap simpul utama; Wapres terikat pada klaster ijazah yang paling kontra, korupsi dan karhutla mengikat banyak menteri", "users"),
       "lede": "Selama 30 Juli – 26 Oktober 2026, judul berita yang menyebut 16 pejabat pemerintah rata-rata ditulis pro, tetapi arahnya berbeda tajam antartokoh. Presiden tetap pro (+18,7 → +18,9). 6 tokoh turun 7 poin atau lebih dari bulan pertama ke bulan ketiga; terdalam CEO Danantara (31,4 poin), Wapres (21,8 poin), dan Kepala Bakom (17,6 poin). Setiap penurunan tajam dipicu peristiwa yang bisa ditunjuk: sorotan pejabat Bakom, polemik ijazah, anjloknya IHSG, karhutla yang meluas, atau pengusutan KPK.",
       "intro": "Lingkaran dalam = klaster isu (angka = MAS klaster). Lingkaran luar = tokoh; warna bingkai = MAS tokoh selama 3 bulan. Garis makin tebal bila tokoh makin sering disebut di klaster itu; warna garis = MAS judul tokoh di klaster tersebut: hijau = cenderung pro (+20 ke atas), abu-abu = berimbang, merah = cenderung kontra (−10 ke bawah).",
       "bullets_bottom": 54,
       "network": {"cluster_value": "score", "compact": True,
                   "nodes": [{"id": i, "kind": "tokoh", "name": photo or f"(jabatan) {lab}", "label": lab, "sublabel": "MAS " + ("+" if m > 0 else "−") + f"{abs(m):.1f}".replace(".", ","),
                              "count": None, "value": None, "score": m, "initials": ini, "x": pp(x, y)[0], "y": pp(x, y)[1], "hub": i == "presiden"}
                             for i, lab, photo, ini, x, y, m in T14]
                            + [{"id": "k-" + i, "kind": "klaster", "name": l, "label": l, "sublabel": None, "count": None, "value": m, "score": m,
                                "initials": None, "x": pp(x, y)[0], "y": pp(x, y)[1], "hub": False} for i, l, x, y, m in K14],
                   "edges": [{"source": a, "target": "k-" + b, "weight": w, "tone": t} for a, b, w, t in E14]},
       "bullets": [{"lead": "Presiden", "text": "terhubung ke 12 klaster dengan volume judul terbesar; porsi terbesar di Istana & Kabinet (53%)."},
                   {"lead": "Wapres", "text": "87% judulnya di klaster ijazah/jabatan dengan MAS −17,3; garis merah paling tebal di peta."},
                   {"lead": "Korupsi & Penegakan Hukum", "text": "mengikat Kapolri, Menteri ATR/BPN, dan Menhut; MAS klaster +9,1."},
                   {"lead": "Karhutla & Bencana", "text": "mengikat Menhut, Menkes, Seskab, dan Mensesneg; MAS klaster +13,7, ditopang judul operasi pemadaman."}],
       "footnote": "Klaster 3 bulan sama dengan 12 klaster Media Summary edisi pagi (belum dipetakan ulang ke 19 isu), ditambah Fiskal & Ekonomi serta Bansos untuk rentang 3 bulan. Inisial = jabatan berganti pemegang dalam periode ini atau foto tidak tersedia. Foto: Wikimedia Commons (kredit di halaman Sumber). Sumber: judul berita daring 30 Jul – 26 Okt 2026 (pagi) dari agregator berita publik, maks. 40 judul per tokoh per pekan; Bulan 1 = 30 Jul–28 Agu, Bulan 2 = 29 Agu–27 Sep, Bulan 3 = 28 Sep–26 Okt; pekan terakhir (22–26 Okt) masih berjalan. MAS (Media Agenda Score) tokoh = intensi redaksi judul berita yang menyebut jabatan/nama tokoh, berbobot jenis media; −100 kontra s.d. +100 pro pemerintah. * = indikatif (judul sedikit). Reaksi warganet, PRS (Public Reaction Score), dan skor gabungan PTS (Perception Total Score) untuk tokoh yang sama ada di halaman PTS pada akhir bagian ini."}

R15 = [  # jabatan, pemegang, bulan 1, 2, 3 (* = indikatif in the month), pemicu bulan 3
    ("CEO Danantara", "Rosan Roeslani", (34.5, True), (23.3, False), (3.1, False), "IHSG anjlok ±11% (16 Okt) dan ucapan \"opportunity\""),
    ("Wapres", "Gibran Rakabuming Raka", (-3.0, False), (-17.9, False), (-24.8, False), "Gugatan syarat pendidikan di MK, desakan 150 guru besar agar mundur"),
    ("Kepala Bakom", "Qodari → Syahganda Nainggolan (dilantik 2 Okt)", (13.8, True), (4.8, False), (-3.8, False), "Sorotan gaya hidup pejabat Bakom, pergantian kepala, ucapan asap & oksigen; kini \"buka pintu kritik\""),
    ("Menhut", "Raja Juli Antoni", (15.5, False), (3.7, False), (-0.5, False), "Desakan mundur karena karhutla dari DPR dan mahasiswa; survei \"menteri terburuk\""),
    ("Menteri ATR/BPN", "Nusron Wahid", (10.8, False), (-1.5, False), (-1.3, False), "KPK usut suap HGB, orang kepercayaan menteri terseret; dua kali tak hadiri panggilan KPK"),
    ("Menteri ESDM", "Bahlil Lahadalia", (20.9, False), (10.7, False), (9.9, False), "BBM langka, rangkap jabatan Menko, survei \"menteri terburuk\"; jaminan stok BBM dan kilang Balikpapan 99% menahan"),
    ("Mensesneg", "Prasetyo Hadi", (24.0, False), (-21.6, True), (17.4, False), "Juru bicara OMC karhutla dan HUT Presiden; sempat terseret kisah pencopotan Menkeu"),
    ("Mensos", "Saifullah Yusuf (Gus Ipul)", (18.2, False), (18.8, False), (17.5, False), "Sorotan dana Muktamar NU dan survei kinerja menteri; Sekolah Rakyat menopang"),
    ("Kapolri", "Listyo Sigit Prabowo → Suyudi Ario Seto (dilantik 1 Okt)", (17.9, False), (17.5, False), (18.0, False), "Pelantikan Kapolri baru (1 Okt); 11 korporasi tersangka karhutla (22 Okt)"),
    ("Presiden", "Prabowo Subianto", (18.7, False), (6.2, False), (18.9, False), "Rapor 2 tahun dan IHSG menahan; pendidikan gratis dan hilirisasi menopang"),
    ("Mentan", "Andi Amran Sulaiman", (24.9, False), (25.7, False), (25.2, False), "Swasembada dan beras fortifikasi; stabil pro", 0.4),
    ("Menkes", "Budi Gunadi Sadikin", (2.5, False), (1.3, False), (6.0, False), "Pencalonan Dirjen WHO dan kenaikan influenza; stabil berimbang"),
    ("Menkop", "Ferry Juliantono", (21.9, False), (20.0, False), (26.2, False), "Kopdes dan usulan gaji PNS lewat koperasi"),
    ("Menkeu", "Purbaya Yudhi Sadewa → Suahasil Nazara (dilantik 14 Sep)", (16.1, False), (1.2, False), (30.1, False), "Pencopotan Menkeu (14 Sep); Menkeu baru tegaskan gaji ASN lewat bank, rombak 5 pejabat eselon I (23 Okt)"),
    ("Seskab", "Teddy Indra Wijaya", (8.3, False), (0.8, False), (24.9, False), "Penyampai instruksi Presiden: pendidikan gratis, kampung nelayan, hilirisasi"),
    ("Kepala BGN", "Sudaryono", (-3.3, False), (-7.4, False), (20.0, False), "Klaim protein anak naik dan SPPG 3T; kasus eks Kepala BGN ke pengadilan"),
]
FN3 = ("Sumber: judul berita daring 30 Jul – 26 Okt 2026 (pagi) dari agregator berita publik, maks. 40 judul per tokoh per pekan; Bulan 1 = 30 Jul–28 Agu, Bulan 2 = 29 Agu–27 Sep, Bulan 3 = 28 Sep–26 Okt; pekan terakhir (22–26 Okt) masih berjalan. "
       "MAS (Media Agenda Score) tokoh = intensi redaksi judul berita yang menyebut jabatan/nama tokoh, berbobot jenis media; −100 kontra s.d. +100 pro pemerintah. * = indikatif (judul sedikit). "
       "Reaksi warganet, PRS (Public Reaction Score), dan skor gabungan PTS (Perception Total Score) untuk tokoh yang sama ada di halaman PTS pada akhir bagian ini.")
p15 = {"type": "tokoh_bulanan", "ref_page": 15,
       "header": H("PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026", "Wapres satu-satunya tokoh dengan MAS (Media Agenda Score) negatif di ketiga bulan; 6 tokoh turun 7 poin atau lebih, Kepala BGN dan Seskab naik paling tinggi", "users"),
       "columns": [{"label": "Tokoh"}, {"label": "Pemegang jabatan (sesuai pemberitaan)"}, {"label": "Bulan 1", "sub": "Jul–Agu"},
                   {"label": "Bulan 2", "sub": "Agu–Sep"}, {"label": "Bulan 3", "sub": "Sep–Okt"}, {"label": "Selisih", "sub": "Bln 3−1"},
                   {"label": "Pemicu utama bulan ketiga"}],
       "rows": [{"jabatan": j, "holder": h, "m1": a[0], "ind1": a[1], "m2": b[0], "ind2": b[1], "m3": c[0], "ind3": c[1], "trigger": t, **({"delta": x[0]} if x else {})} for j, h, a, b, c, t, *x in R15],
       "footnote": "Urut dari penurunan terbesar. Warna sel: hijau = cenderung pro (+20 ke atas), abu-abu = berimbang, merah = cenderung kontra (−10 ke bawah). " + FN3}

W16 = [  # tokoh, weekly MAS (h = hollow/indikatif), annotations (index, text, above?) — read off the reference
    ("Kepala Bakom", [(0, 1), 33.5, (-17, 1), 10, 20, 3, 20, (33, 1), -10, -3, -10, 2, -5], [(8, "Sorotan gaya hidup\npejabat Bakom", 0), (10, "Ucapan asap &\noksigen disorot", 0), (12, "\"Buka pintu\nkritik\"", 1)]),
    ("Wapres", [-18, -12, 0, 18, 7, -5, -18, -43, -18, -25, -22, -27, -30], [(0, "Desakan mundur\n& isu ijazah", 0), (7, "Gugatan syarat\npendidikan di MK", 0), (12, "150 guru besar\ndesak mundur", 0)]),
    ("Menhut", [5, 13, 20, 17, 7, 5, 20, -3, 0, 5, 0, -20, 5], [(9, "Desakan mundur\n(karhutla meluas)", 0), (11, "Survei \"menteri\nterburuk\"", 1)]),
    ("Menteri ATR/BPN", [-3, 30, 15, (-3, 1), -7, 7, 28, -20, -18, 0, 7, 0, -9], [(7, "Desakan periksa &\ncopot (suap HGB)", 0), (12, "Dua kali tak hadiri\npanggilan KPK", 0)]),
    ("Menteri ESDM", [-6, 35, 23, 18, 10, 3, 18, 10, 20, 10, -5, 10, 22], [(10, "BBM langka & survei\n\"menteri terburuk\"", 0), (12, "Kilang Balikpapan 99%,\nstok BBM aman", 1)]),
    ("Kapolri", [17, 15, 33, 7, 7, 15, 22, 25, (26, 1), 17, 22, 8, 25], [(3, "Masa jabatan\ndigugat ke MK", 0), (9, "Suyudi dilantik\n(1 Okt)", 0), (12, "11 korporasi tersangka\nkarhutla", 1)]),
    ("Kepala BGN", [7, 3, -13, -8, 13, -12, -5, -8, (32, 1), 15, 30, 20, 7], [(5, "Tuding guru &\nwartawan", 0), (9, "Klaim protein anak\nnaik, SPPG 3T", 1)]),
    ("Seskab", [-2, 20, 2, 13, -7, -15, 0, 7, 5, 5, 23, 68, 17], [(11, "Survei: Seskab\nterpopuler", 1)]),
]
pt16 = lambda v: {"v": v[0], "hollow": True} if isinstance(v, tuple) else {"v": v}
p16 = {"type": "tokoh_mingguan", "ref_page": 16,
       "header": H("PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026", "Penurunan MAS (Media Agenda Score) mingguan dipicu peristiwa yang dapat ditunjuk: sorotan pejabat Bakom, polemik ijazah, IHSG anjlok, karhutla, dan pengusutan KPK", "users"),
       "intro": "Pita abu-abu = berimbang (−10 s.d. +20). Titik berongga = pekan indikatif (judul sedikit). Label = peristiwa pemicu pada pekan itu. Sumbu: awal pekan (Kamis); pekan pertama dihitung mulai 30 Jul, pekan terakhir 22–26 Okt masih berjalan.",
       "x_labels": {"0": "30 Jul", "3": "20 Agu", "8": "24 Sep", "12": "22 Okt"},
       "panels": [{"title": t, "points": [pt16(v) for v in vals], "annotations": [{"i": i, "text": x, "above": bool(a)} for i, x, a in ann]} for t, vals, ann in W16],
       "footnote": FN3}

import os

HERE = os.path.dirname(os.path.abspath(__file__))
def parsed(name):  # pages parsed from the reference text by parse_*.py (scratch helpers)
    return json.loads(Path(os.path.join(HERE, name)).read_text(encoding="utf-8"))

T17 = parsed("ms_p17_19.json")
p17 = {"type": "tokoh_klaster", "ref_page": 17,
       "header": H("PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026", "Menteri ATR/BPN tersedot ke klaster korupsi; karhutla mendominasi judul Menhut dan menyeret Menkes pada bulan ketiga; judul Kepala Bakom ikut masuk isu Istana dan Wapres", "users"),
       "intro": "Tiga klaster teratas per tokoh per bulan. Persentase = porsi judul tokoh di klaster itu; angka berwarna = MAS (Media Agenda Score) judul tokoh di klaster tersebut.",
       "columns": ["Tokoh", "Bulan 1 · 30 Jul–28 Agu", "Bulan 2 · 29 Agu–27 Sep", "Bulan 3 · 28 Sep–26 Okt"],
       "rows": T17["p17"]["rows"], "notes_title": "CARA MEMBACA PERGESERAN", "notes": T17["p17"]["notes"],
       "footnote": T17["p17"]["footnote"]}
prof = lambda n, eyebrow: {"type": "tokoh_profil", "ref_page": n, "header": H(eyebrow, T17[f"p{n}"]["title"], "users"),
                           "cards": T17[f"p{n}"]["cards"], "footnote": T17[f"p{n}"]["footnote"]}
p18 = prof(18, "PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026 · PROFIL")
p19 = prof(19, "PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026 · PROFIL")

A20 = [  # tokoh, kondisi, arahan, prioritas
    ("Kepala Bakom", "Turun tajam: dari penyampai capaian menjadi pihak yang disorot.", "Tuntaskan klarifikasi soal pejabat yang disorot dan anggaran iklan dengan data. Hindari analogi atau candaan dalam isu bencana; kembalikan Bakom ke peran penyampai data lintas kementerian.", True),
    ("Wapres", "Satu-satunya tokoh dengan MAS negatif di ketiga bulan dan terus turun; nyaris seluruh judul soal ijazah.", "Satu pintu jawaban hukum lewat kuasa hukum atau Setwapres, tanpa komentar pejabat lain. Ganti agenda dengan kerja lapangan terukur (pemulihan bencana, pemagangan, UMKM muda) dan rilis data kunjungan setiap pekan.", True),
    ("Menhut", "Turun tajam; desakan mundur mengikuti meluasnya karhutla.", "Pantau dan laporkan titik panas, luas terbakar, dan penegakan hukum korporasi setiap hari. Hadirkan Menhut di lokasi bersama BNPB; jawab kritik dengan angka, bukan pembelaan.", True),
    ("Menteri ATR/BPN", "Berbalik kontra sejak kasus suap HGB.", "Pisahkan pesan proses hukum (hormati KPK, tidak intervensi) dari pesan layanan. Siapkan rilis angka layanan pertanahan dan langkah bersih-bersih internal, disampaikan juru bicara kementerian, bukan menteri.", False),
    ("Menteri ESDM", "Turun karena BBM langka dan survei kinerja.", "Umumkan stok BBM per daerah secara rutin dan jadwal normalisasi di titik langka. Jawab soal rangkap jabatan dengan pembagian tugas yang jelas; dorong peresmian proyek gas sebagai bukti kerja.", False),
    ("CEO Danantara", "Penurunan terdalam tiga bulan; jatuh ke berimbang setelah IHSG anjlok.", "Satu narasi stabilisasi pasar bersama OJK, BEI, dan Kemenkeu. Hindari diksi yang terdengar meremehkan kerugian investor; tonjolkan langkah konkret dan data investasi.", False),
    ("Kepala BGN", "Pulih ke pro pada Oktober.", "Pertahankan dengan data keamanan pangan dan penanganan setiap kasus keracunan dalam 24 jam. Hindari menyalahkan guru, wartawan, atau pengkritik.", False),
    ("Menkeu", "Turun saat pergantian menteri, lalu pulih.", "Jaga konsistensi pesan fiskal (defisit, belanja, gaji ASN) dan luruskan cepat hoaks tentang menteri lama dan baru.", False),
    ("Presiden & Seskab", "Presiden turun di bulan kedua lalu pulih; Seskab naik tajam sebagai penyampai instruksi.", "Teruskan pola pengumuman kebijakan lewat Seskab. Siapkan jawaban untuk \"rapor merah 2 tahun\" dengan capaian per program.", False),
    ("Kapolri", "Stabil di kisaran +18 melewati pergantian Kapolri.", "Amplifikasi program 100 hari dan respons cepat atas laporan warga; jaga netralitas dalam laporan terkait Wapres.", False),
]
p20 = {"type": "tokoh_arahan", "ref_page": 20,
       "header": H("PETA TOKOH 3 BULAN · 30 JUL – 26 OKT 2026 · ARAHAN", "Prioritas komunikasi dua pekan ke depan: Kepala Bakom, Wapres, dan Menhut; momentum Kepala BGN, Seskab, dan Kapolri dijaga", "users"),
       "columns": ["Tokoh", "Kondisi narasi 3 bulan", "Arahan"],
       "rows": [{"tokoh": a, "kondisi": b, "arahan": c, "priority": d} for a, b, c, d in A20],
       "footnote": "Krem = prioritas utama. Arahan disusun dari pola pemberitaan 3 bulan; uji ulang dengan pemantauan harian. Reaksi warganet, PRS (Public Reaction Score), dan skor gabungan PTS (Perception Total Score) untuk tokoh yang sama ada di halaman PTS pada akhir bagian ini."}

def _v(tok):
    return [float(tok.rstrip("*").replace("−", "-").replace(",", ".").replace("+", "")), tok.endswith("*")]
ROWS21 = """Wapres −11,9 −33,2 −21,8 −16,2 −12,7 −28,2
Menhut +7,5 −44,8 −15,0 −11,6* −9,2 −11,6*
Menteri ATR/BPN +2,5 −35,2 −9,6 +2,0 −5,1* −17,7
Kepala Bakom +6,7 −36,0 −9,0 +0,1 −3,6 −10,5
Presiden +16,0 −29,2 −3,2 −0,8 +2,3 −5,5
Kepala BGN +3,9 −16,2 −2,2 −5,0* −7,6 +11,7*
Menkes +2,8 +0,7 +2,0 −0,5* +5,0* +1,7*
Menkeu +17,7 −20,5 +4,1 +16,5 −2,6 +0,9
Menteri ESDM +14,7 −17,1 +4,4 +14,4 +5,8 −2,9
Kapolri +17,9 −16,3 +7,1 +14,6 −1,8* +9,8
Kepala Danantara +12,7 −12,5* +7,3* +8,8* +17,1* +1,0*
Menkop +21,8 −20,4 +7,9 +3,7 +10,0* +12,7*
Mensesneg +7,3 +13,5* +8,4* +9,0* +2,6* +11,8*
Seskab +11,1 +10,1* +10,9* +8,7* −3,8* +23,0*
Mentan +22,1 +9,9 +17,4 +8,4* +25,6* +15,6*
Mensos +18,5 +17,2* +18,3* +20,6* +22,7* +10,7*"""
p21 = {"type": "tokoh_pts", "ref_page": 21,
       "header": H("PETA TOKOH 3 BULAN · PTS (PERCEPTION TOTAL SCORE)", "Gabungan media dan warganet: Wapres paling rendah, disusul Menhut dan Menteri ATR/BPN; Mensos dan Mentan paling positif", "users"),
       "lede": "PTS (Perception Total Score) menggabungkan arah pemberitaan media, MAS (Media Agenda Score), dan reaksi warganet di media sosial, PRS (Public Reaction Score), dengan bobot setara. Selama 23 Juli – 23 Oktober 2026, arah pemberitaan media umumnya berimbang hingga pro (MAS positif untuk 15 dari 16 tokoh), tetapi warganet jauh lebih kritis: PRS 11 dari 16 tokoh negatif. Akibatnya PTS sebagian besar tokoh berada di zona berimbang. PTS terendah ada pada Wapres (−21,8), Menhut (−15,0), dan Menteri ATR/BPN (−9,6).",
       "columns": ["Tokoh (jabatan)", "MAS media", "PRS warganet", "PTS 3 bulan", "PTS 23 Jul–22 Agu", "PTS 23 Agu–22 Sep", "PTS 23 Sep–23 Okt"],
       "rows": [{"tokoh": " ".join(t[:-6]), "values": [_v(x) for x in t[-6:]]} for t in (ln.split() for ln in ROWS21.strip().splitlines())],
       "reading_note": "Cara membaca: PTS = ½ MAS + ½ PRS; bila komentar warganet tipis, bobot PRS diturunkan sebanding kecukupan data dan nilai ditandai * (indikatif). Hijau = pro (≥ +20 tua, ≥ +10 muda), merah = kontra (≤ −20 tua, ≤ −10 muda), abu-abu = berimbang. Jabatan dibaca sebagai pemegang jabatan selama periode; Menkeu mencakup pergantian pejabat dalam periode ini.",
       "footnote": "Sumber: judul berita daring dan unggahan serta komentar publik 23 Jul – 23 Okt 2026 yang menyebut jabatan/nama tokoh; komentar dibaca dan diberi label satu per satu (pro/kontra/netral; tidak relevan, spam, dan unggahan terkoordinasi dibuang). Hitungan PTS dari edisi Peta Tokoh 3 Bulan 23 Okt (belum diperbarui hari ini). * = indikatif."}

# p22: outlets (berita 48 jam, MAS); MAS from the page text where printed, the rest read off the chart's exact-position dots
P22 = [("TVRI News", 7, 71.4), ("garuda.tv", 9, 62), ("semaraknews.co.id", 7, 58), ("Nasional Update", 10, 52), ("beritakota.id", 7, 45),
       ("akurat.co", 7, 37), ("rmoljabar.id", 8, 40), ("politikindonesia.id", 9, 31), ("feedberry.com", 7, 24), ("infoindonesia.id", 11, 25),
       ("cirebontimes.com", 7, 15), ("konteks.co.id", 8, 17), ("harianterbit.com", 11, 12), ("kendaripos.fajar.co.id", 8, 4), ("bontangpost.id", 7, 0),
       ("Republika", 8, -12), ("teras.id", 7, -23), ("indopolitika.com", 10, -15), ("afu.id", 11, -3), ("voi.id", 8, -28),
       ("beritanasional.com", 7, -33), ("pilihanindonesia.com", 9, -37), ("journalistindependent.com", 11, -30), ("Law-Justice", 12, -52),
       ("Tirto", 12, 45.5), ("aktual.com", 12, 63), ("news.harianjogja.com", 13, 70), ("industry.co.id", 12, 55), ("owrite.id", 12, 40),
       ("koranbumn.com", 13, 46), ("pojoksatu.id", 14, 31), ("Koran Jakarta", 14, 22), ("Liputan6", 13, 5), ("Okezone", 14, -7),
       ("monitorindonesia.com", 14, -20), ("korankota.com", 16, -36), ("ketik.com", 16, 55), ("fajar.co.id", 17, 41), ("suaralandak.co.id", 17, 28),
       ("pantau.com", 17, 20), ("ntvnews.id", 17, 4), ("suaragarut.id", 17, -17), ("Beritasatu", 18, -13.3), ("Merdeka.com", 19, -50),
       ("Rakyat Merdeka", 21, 47.4), ("Investortrust", 19, 46.2), ("SINDOnews", 20, 47), ("JPNN", 19, 38), ("CNBC Indonesia", 21, 20),
       ("RMOL", 20, 10), ("Bloomberg Technoz", 22, -5), ("CNN Indonesia", 22, -15), ("Pikiran Rakyat", 21, -15.0), ("VIVA", 23, 42.1),
       ("iNews", 24, 20.0), ("kumparan", 24, 14.3), ("Investor Daily", 23, 20), ("gadget.qoo10.co.id", 24, 5), ("inilah.com", 25, -6),
       ("Warta Ekonomi", 27, -18.2), ("Suara.com", 30, 34.6), ("lensahukum.co.id", 31, 18.2), ("Disway", 33, -3.2), ("Kontan", 32, 4),
       ("Media Indonesia", 32, 13.6), ("Metro TV", 37, 20.0), ("Bisnis.com", 39, 28.0), ("inforiau.co", 32, 15), ("chatnews.id", 40, 13.3),
       ("ANTARA", 47, 23.9), ("RRI", 48, 16.2), ("detikcom", 44, -2.6), ("demokratis.co.id", 47, 7.9), ("KompasTV", 46, -31.1),
       ("Kompas.com", 69, 11.4), ("Jawa Pos", 72, 4.3), ("Tribunnews", 84, -12.8)]
p22 = {"type": "peta_kanal_media", "ref_page": 22,
       "header": H("PETA KANAL MEDIA", "TVRI News, Rakyat Merdeka, Investortrust, dan Tirto memuat judul paling pro; KompasTV, Warta Ekonomi, Pikiran Rakyat, dan Tribunnews paling kritis", "globe-chat"),
       "intro": "Posisi logo: ke kanan = makin banyak memberitakan isu pemerintah; ke atas = Media Agenda Score makin pro (intensi redaksi judul berita). Garis putus-putus = median volume. Titik kecil menunjukkan posisi tepat bila logo digeser agar tidak bertumpuk.",
       "scatter": {"x_label": "Jumlah berita 48 jam (skala log)", "y_label": "MAS (Media Agenda Score): intensi redaksi judul, −100 kontra s.d. +100 pro",
                   "x_scale": "log", "x_min": 6, "x_max": 95, "x_ticks": [7, 10, 15, 20, 30, 50, 70], "y_min": -60, "y_max": 100, "fixed_y": True,
                   "y_ticks": [-60, -40, -20, 0, 20, 40, 60, 80, 100], "median_x": 12,
                   "quadrants": {"tl": "Volume kecil · judul cenderung pro", "tr": "Volume besar · judul cenderung pro",
                                 "bl": "Volume kecil · judul cenderung kontra", "br": "Volume besar · judul cenderung kontra"},
                   "points": [{"name": n, "berita": b, "score": m} for n, b, m in P22]},
       "callouts": [{"tone": "pos", "title": "Penguat judul pro", "text": "TVRI News (+71,4), Rakyat Merdeka (+47,4), Investortrust (+46,2), Tirto (+45,5), dan VIVA (+42,1) paling banyak memuat capaian program, bantahan isu Dubes Singapura, pasokan BBM, dan penegakan hukum. ANTARA (+23,9) dan RRI (+16,2) juga cenderung pro."},
                    {"tone": "neg", "title": "Perlu pendekatan khusus", "text": "KompasTV (−31,1), Warta Ekonomi (−18,2), Pikiran Rakyat (−15,0), Beritasatu (−13,3), dan Tribunnews (−12,8) lebih kritis, terutama soal ijazah Wapres, kabut asap, MBG, dan kinerja kabinet."}],
       "footnote": "Sumber: berita daring 48 jam; media dengan sedikitnya 7 berita. Situs pemerintah (.go.id) tidak dimasukkan. Logo: favicon situs resmi media dan Wikimedia Commons (kredit di halaman Sumber). " + READ}

B23 = [("Tribunnews", 37, 92, 18, -12.8), ("Jawa Pos", 11, 43, 14, 4.3), ("ANTARA", 3, 29, 14, 23.9), ("KompasTV", 15, 27, 2, -31.1),
       ("Kompas.com", 3, 33, 8, 11.4), ("demokratis.co.id", 7, 21, 10, 7.9), ("detikcom", 11, 17, 10, -2.6), ("RRI", 3, 25, 9, 16.2),
       ("Disway", 8, 15, 7, -3.2), ("Metro TV", 2, 19, 8, 20.0), ("chatnews.id", 4, 17, 8, 13.3), ("Suara.com", 1, 14, 10, 34.6),
       ("Bisnis.com", 2, 14, 9, 28.0), ("Warta Ekonomi", 6, 13, 2, -18.2), ("lensahukum.co.id", 3, 11, 9, 18.2),
       ("Media Indonesia", 4, 11, 8, 13.6), ("kumparan", 3, 12, 7, 14.3), ("iNews", 3, 11, 7, 20.0)]
T23 = [("Tribunnews", -12.8, "Ijazah Wapres (17%), Korupsi & Penegakan Hukum (11%)", "Ijazah Wapres (14 judul kontra)"),
       ("Jawa Pos", 4.3, "Kekeringan, Banjir & Longsor (19%), BBM & Hilirisasi (17%)", "Kekeringan, Banjir & Longsor (5 judul kontra)"),
       ("ANTARA", 23.9, "Karhutla & Kabut Asap (15%), Swasembada & Harga Pangan (13%)", "Karhutla & Kabut Asap (1 judul kontra)"),
       ("KompasTV", -31.1, "Ijazah Wapres (58%), Karhutla & Kabut Asap (24%)", "Ijazah Wapres (10 judul kontra)"),
       ("Kompas.com", 11.4, "IHSG, MSCI & Rupiah (27%), RI–Singapura: Isu Dubes & Ekspor Gas (16%)", "Ijazah Wapres (2 judul kontra)"),
       ("demokratis.co.id", 7.9, "IHSG, MSCI & Rupiah (61%), BBM & Hilirisasi (8%)", "IHSG, MSCI & Rupiah (3 judul kontra)"),
       ("detikcom", -2.6, "Sekolah Rakyat (24%), Ijazah Wapres (13%)", "Ijazah Wapres (4 judul kontra)"),
       ("RRI", 16.2, "Program MBG (16%), Karhutla & Kabut Asap (11%)", "Program MBG (1 judul kontra)")]
p23 = {"type": "kanal_media_rincian", "ref_page": 23, "intro": None,
       "header": H("PETA KANAL MEDIA (RINCIAN)", "Judul media publik lebih pro daripada media nasional swasta; situs pemerintah jadi kanal tambahan", "globe-chat"),
       "bars": {"title": "18 MEDIA DENGAN BERITA TERBANYAK", "x_max": 160, "x_step": 20, "legend": {"neg": "Judul kontra", "neu": "Netral", "pos": "Judul pro"},
                "rows": [{"name": n, "neg": a, "neu": b, "pos": c, "score": m} for n, a, b, c, m in B23]},
       "jenis": {"title": "MAS (MEDIA AGENDA SCORE) MENURUT JENIS MEDIA",
                 "rows": [{"label": "Media publik", "sublabel": "ANTARA, RRI, TVRI, InfoPublik", "pos": 38.0, "neu": 58.0, "neg": 4.0, "score": 22.9},
                          {"label": "Media nasional swasta", "sublabel": "Kompas, detikcom, Tempo, CNN, dll.", "pos": 22.0, "neu": 59.0, "neg": 19.0, "score": 5.0},
                          {"label": "Media lain dan daerah", "sublabel": "portal daerah dan situs berita lain", "pos": 24.0, "neu": 60.0, "neg": 16.0, "score": 8.9}],
                 "note": "Situs pemerintah (.go.id) juga aktif memberitakan program: semua judulnya pro atau netral (MAS +51,9). Kanal ini tidak dimasukkan ke peta media agar perbandingan tetap adil, tetapi berguna sebagai sumber kutipan bagi media."},
       "perhatian": {"title": "YANG PERLU DIPERHATIKAN", "bullets": [
           "Tribunnews: volume terbesar dengan MAS −12,8; siapkan paket data dan narasumber cepat untuk MBG, kabut asap, dan isu kabinet.",
           "KompasTV (−31,1) kritis lewat talkshow soal Wapres: kirim jawaban hukum satu pintu dan narasumber yang siap tampil.",
           "Media ekonomi seperti Bisnis.com (+28,0) dan Investortrust (+46,2) relatif pro; manfaatkan untuk data IHSG, investasi, dan pasokan BBM."]},
       "table": {"title": "ISU YANG PALING SERING DIANGKAT MEDIA UTAMA", "columns": ["Media", "MAS", "Isu terbanyak (porsi berita media tsb.)", "Isu dengan judul kontra terbanyak"],
                 "rows": [{"media": m, "score": v, "klaster_terbanyak": a, "paling_negatif": b} for m, v, a, b in T23]},
       "footnote": "Sumber: berita daring 48 jam. Angka di ujung batang = MAS media tersebut (bobot sama dalam satu media). " + READ}

R24 = [("Sekolah Rakyat", 32.7, False, 31.8), ("RI-Singapura", 18.7, False, 30.6), ("3 Juta Rumah", 13.5, True, 52.8), ("Narkoba/judol", 3.6, True, -8.6),
       ("Stimulus", -2.6, True, -6.0), ("BBM", -3.9, True, 31.2), ("Sidang Kabinet", -6.4, False, 27.8), ("BPJS & CKG", -10.7, False, 10.7),
       ("Guru honorer", -11.1, False, -7.0), ("Ijazah Wapres", -13.6, True, -47.3), ("Demo 28 Okt", -16.4, True, -11.8), ("Kopdes & ASN", -16.8, True, 12.9),
       ("Kekeringan/banjir", -19.7, True, -18.0), ("IHSG & Rupiah", -19.9, True, 14.5), ("Reshuffle", -28.2, True, -26.0), ("Karhutla", -30.0, True, -10.9),
       ("MBG", -38.9, True, -6.2), ("Harga pangan", -39.7, True, -9.3), ("Korupsi", -41.1, False, -6.6)]
POSTS24 = [
    ("Singapura", "Spotlight Wave", "24 Okt 13.50", "Menteri ESDM Bahlil Lahadalia menyebut pemerintah mempertimbangkan untuk tidak memperpanjang ekspor gas ke negara …", "Tayang 1.600,0 rb · Suka 96,8 rb · Komentar 6.075 · Bagikan 7.374", 100, "Netral"),
    ("2 Tahun", "Muda Bersuara", "25 Okt 13.04", "PRESIDEN SOLUSI, APA KATA MASYARAKAT? Dua tahun kepemimpinan Prabowo menjadi momentum untuk mengevaluasi janji, …", "Tayang 269,8 rb · Suka 71,6 rb · Komentar 1.793 · Bagikan 2.274", 98, "Netral"),
    ("BPJS", "Random Tv", "25 Okt 13.20", "Kalo beneran di hapus BPJS wah gendeng sih prabowo […] #prabowo #presiden #gagal", "Tayang 333,6 rb · Suka 61,8 rb · Komentar 1.417 · Bagikan 8.054", 97, "Negatif"),
    ("Karhutla", "Serba Core", "24 Okt 14.12", "Buat pemerintah yang punya wewenang, dengarkan suara mereka dan beri solusi yang lebih nyata dan masif #karhutla …", "Tayang 261,5 rb · Suka 24,1 rb · Komentar 752 · Bagikan 2.593", 89, "Negatif"),
    ("SR", "Sekolah Rakyat Deli Serdang", "25 Okt 13.51", "Mungkin kakak-kakak mahasiswa Universitas Negeri Medan belum semuanya tahu bahwa Sekolah Rakyat di Sumatera Utara …", "Tayang 121,4 rb · Suka 13,3 rb · Komentar 793 · Bagikan 645", 83, "Netral"),
]
p24 = {"type": "medsos_skor", "ref_page": 24,
       "header": H("PERCAKAPAN MEDIA SOSIAL", "PRS (Public Reaction Score) negatif di 15 dari 19 isu; 3 juta rumah dan BBM & hilirisasi diberitakan lebih baik daripada tanggapan warga", "globe-chat"),
       "lede": "Public Reaction Score (PRS) gabungan komentar warga, judul unggahan, dan judul berita negatif di 15 dari 19 isu utama, terendah −41,1 (korupsi). Selisih terbesar media dan publik ada di 3 juta rumah (MAS +52,8, PRS +13,5*) dan BBM & hilirisasi (MAS +31,2, PRS −3,9*): kabar capaian belum diterima warga. Sekitar 46% interaksi jatuh pada dua video: pemangkasan ekspor gas ke Singapura (sekitar 1,6 juta tayang) dan evaluasi dua tahun kepemimpinan Presiden (\"apa kata masyarakat?\").",
       "rows": [{"label": l, "prs": p, "prs_indicative": i, "mas": m} for l, p, i, m in R24],
       "viral": {"title": "VIRAL METER HARI INI", "value": 87, "lead": "Tinggi (87/100).", "text": "Rata-rata skor 10 unggahan dengan interaksi terbanyak. Satu dari sepuluh unggahan teratas positif, tiga negatif, sisanya netral."},
       "posts_title": "UNGGAHAN DENGAN INTERAKSI TERTINGGI",
       "posts": [{"tag": t, "account": a, "when": w, "text": x, "metrics": m, "vm": v, "narasi": n} for t, a, w, x, m, v, n in POSTS24],
       "footnote": "Sumber: unggahan publik berbahasa Indonesia yang memuat kata kunci isu pemerintah, 24 Okt 06.00 – 26 Okt 06.30 WIB, dihimpun lewat Apify, Bright Data (cadangan), dan pencarian unggahan publik; unggahan spam, komentar seragam, dan di luar topik dikeluarkan. Angka interaksi sesuai yang tercatat saat pengambilan data (26 Okt pagi). Komentar teratas dari komentar warga yang dihimpun untuk perhitungan PRS."}
p25 = {"type": "medsos_lanjutan", "ref_page": 25,
       "header": H("PERCAKAPAN MEDIA SOSIAL (LANJUTAN)", "Warga cemas atas kabar \"BPJS dihapus\", membela Sekolah Rakyat, dan mendukung pemangkasan ekspor gas, tetapi mengeluhkan korupsi dan belanja harian", "globe-chat"),
       "comments_title": "KOMENTAR TERATAS · komentar warga dengan suka terbanyak per isu (dihimpun untuk perhitungan PRS)",
       "comments": [{"tag": t, "text": x, "likes": l} for t, x, l in [
           ("BPJS", "serius mau di hapus?? ya Allah..kasian yg lg pd skt..sementara biaya kesehatan saat ni mahal..", "15,4 rb suka"),
           ("RI–Singapura", "Ok gas dah cut, jerebu bila pulak cut", "9,5 rb suka"),
           ("Sekolah Rakyat", "kenapa media2 besar di indonesia kok gak bisa mengangkat nya ya", "2,7 rb suka"),
           ("Korupsi", "gembar gembor mau brantas korupsi tp apaa omong kosong", "373 suka"),
           ("Harga pangan", "kangen 2015 an yaaa aku msh bisa belanja ke pasar 200 rb untuk seminggu", "10 suka")]],
       "table_title": "UNGGAHAN TERATAS DI ISU PERLUASAN · interaksi terbanyak per isu",
       "rows": [{"isu": a, "post": b, "interaksi": c, "vm": d, "narasi": e} for a, b, c, d, e in [
           ("kesehatan (CKG & BPJS)", "Random Tv · \"Kalo beneran di hapus BPJS wah gendeng sih prabowo […] #prabowo #presiden #gagal\"", "71,3 rb", 97, "Negatif"),
           ("kekeringan & banjir", "Metro Buana · \"Subang, Metrobuana – Krisis air bersih yang melanda Desa Sarireja, Kecamatan Jalancagak, Kabupaten Subang, selama …\"", "196", 46, "Negatif"),
           ("guru honorer", "TOLAK PERALIHAN PPPK KE PNS · \"#pnsguru #pppkguru #cpns2027 #cpnsguru #honorer Penasaran hasil keputusan lintas kementerian dengan DPR RI? Simak info …\"", "1.133", 61, "Positif"),
           ("korupsi", "IDN Times · \"KPK Tahan 7 Tersangka Dugaan Korupsi di BBPJN Sumut Komisi Pemberantasan Korupsi (KPK) menahan tujuh dari delapan …\"", "199", 46, "Negatif"),
           ("stimulus", "~yarsa~ · \"AKHIR TAHUN BANTUAN BIKIN KPM SALTING, DOMPET SAMPAI IKUT ISTIGHFAR! Sahabat Bansos, tetap pantau info resmi PKH BPNT …\"", "148", 43, "Positif"),
           ("MBG", "ferizandra · \"Ratusan Murid dan Guru SMPN 1 Jatisrono Wonogiri Mengalami Gejala Mengarah Keracunan, Sampel MBG Diperiksa... Muncul …\"", "78", 38, "Negatif")]],
       "after": "Selain kesehatan, isu perluasan masih sepi di media sosial (Viral Meter rendah–sedang). Video kabar \"BPJS dihapus\" (sekitar 334 ribu tayang) tampil di halaman sebelumnya; komentar warga di video sejenis mayoritas cemas dan menolak.",
       "notes_title": "CATATAN UNTUK BAKOM",
       "notes": ["Pemangkasan ekspor gas ke Singapura paling viral dan komentar warga cenderung mendukung, tetapi warga negara tetangga mengaitkannya dengan kabut asap: pisahkan pesan kebijakan energi dari isu karhutla dan isu pertemuan Dubes.",
                 "Warga membela Sekolah Rakyat dan bertanya mengapa media besar tidak mengangkatnya: siapkan paket kisah siswa dan orang tua untuk media nasional. Catatan: PRS Sekolah Rakyat banyak ditopang komentar di satu–dua video.",
                 "Komentar soal korupsi dan belanja harian paling kontra: jawab dengan bukti penindakan dan operasi pasar, bukan klaim umum. Kabar \"BPJS dihapus\" sudah memicu komentar cemas (15,4 rb suka untuk komentar teratas): klarifikasi resmi perlu terbit hari ini."],
       "reading_note": "Cara membaca: batang/kolom PRS = Public Reaction Score (komentar warga 60%, judul unggahan 20%, judul berita 20%); belah ketupat/kolom MAS = Media Agenda Score topik 24 jam, yaitu intensi redaksi judul berita. PRS edisi ini memakai tambahan komentar video sehingga dapat berbeda dari Daily Brief Lite. Keduanya −100 kontra s.d. +100 pro pemerintah; * = indikatif. Viral Meter (0–100) dari suka, komentar, dan bagikan; 70–100 tinggi dan perlu segera diperhatikan.",
       "footnote": "Kutipan ditulis apa adanya. Persentase dan skor dihitung dari komentar yang relevan; komentar seragam/terindikasi bot dikeluarkan. " + READ}

W26P = [("perkuat", 13.1, 0), ("dukung", 7.6, 0.2), ("capai", 7.3, 0), ("apresiasi", 7.3, 0), ("swasembada", 3.3, 0), ("puas", 3.3, 0),
        ("terbaik", 2.5, 0), ("jaga", 1.8, 1.9), ("aman", 1.5, 0.3), ("dorong", 0.4, 0.3), ("stabilitas", 0.2, 0.2), ("tindak", 0.0, 0.3)]
W26N = [("soroti", 11.5, 0.2), ("desak", 9.3, 0.2), ("polemik", 7.9, 0), ("krisis", 5.6, 0), ("kritik", 3.9, 0), ("evaluasi", 2.3, 0.4),
        ("belum", 1.7, 1.7), ("gaji", 1.1, 1.0), ("risiko", 1.1, 0), ("diduga", 0.8, 0.4), ("beban", 0.6, 0.2), ("dibatalkan", 0.0, 0)]
PS26 = [("ESDM & Pertamina", 20.1, 22.9, 45, 83, 14), ("Polri", 19.5, 8.2, 33, 83, 21), ("Danantara", 13.8, 15.9, 17, 77, 3), ("KPK", 13.2, -2.0, 7, 77, 10),
        ("OJK & BEI", 6.8, 22.8, 12, 34, 2), ("BNPB/BPBD", 6.4, 5.4, 5, 38, 2), ("Kemenkes", 3.6, 0.0, 4, 17, 4), ("BGN", 3.3, 7.0, 5, 14, 4),
        ("Kementan, Bapanas & Bulog", 2.9, 55.9, 13, 5, 3), ("Bakom", 2.2, 45.6, 7, 8, 0), ("Kemensos", 2.2, 86.5, 14, 1, 0), ("Kemenkeu", 2.0, 34.0, 7, 7, 2),
        ("Kejaksaan", 1.5, 0.0, 0, 8, 1), ("Kementerian PKP", 1.2, 100.0, 7, 0, 0), ("Istana & Setneg/Seskab", 0.6, -25.0, 1, 1, 2),
        ("Kemenhut", 0.4, -10.0, 0, 1, 2), ("Kemenkop", 0.3, 0.0, 0, 2, 0)]
p26 = {"type": "analisis_tambahan", "ref_page": 26,
       "header": H("ANALISIS TAMBAHAN", "Judul pro membingkai rumah, bantahan isu Dubes Singapura, dan hilirisasi; judul kontra membingkai harga cabai, ijazah Wapres, dan partai oposisi", "search"),
       "kata_pembingkai": {"title": "1 · KATA PEMBINGKAI JUDUL", "caption": "Persen judul yang memuat kata tersebut (batang tipis abu-abu = persen di kubu lawan).",
                           "positif": {"title": "Judul berita pro", "x_max": 16, "x_ticks": [0, 2, 4, 6, 8, 10, 12, 14, 16], "rows": [{"word": w, "pct": a, "pct_lawan": b} for w, a, b in W26P]},
                           "negatif": {"title": "Judul berita kontra", "x_max": 14, "x_ticks": [0, 2, 4, 6, 8, 10, 12, 14], "rows": [{"word": w, "pct": a, "pct_lawan": b} for w, a, b in W26N]},
                           "note": "Di luar kata penilai pada grafik, judul pro paling khas memuat \"rumah\", \"MBR\", \"hilirisasi\", serta \"Dino\", \"Mujani\", dan \"Kedubes\" (bantahan isu Dubes Singapura). Judul kontra paling khas memuat \"cabai\", \"rawit\", \"telur\", \"PDIP\", \"PKS\", \"ijazah\", dan \"Jokowi\". Perluasan isu menambah kritik soal harga pangan; kritik politik tetap bertumpu pada isu Wapres."},
       "pangsa_suara": {"title": "2 · PANGSA SUARA KEMENTERIAN/LEMBAGA", "caption": "Persen sebutan · Media Agenda Score (MAS)", "score_prefix": "MAS ",
                        "x_max": 200, "x_step": 50, "rows": [{"label": l, "pct": p, "score": m, "pos": a, "neu": b, "neg": c} for l, p, m, a, b, c in PS26],
                        "bullets": ["ESDM & Pertamina (20,1%), Polri (19,5%), Danantara (13,8%), dan KPK (13,2%) paling sering disebut.",
                                    "Bakom menjadi lembaga kesepuluh tersering (2,2%) dengan MAS +45,6, lewat penguatan humas daerah, penyatuan narasi pusat–daerah, dorongan bagi hasil yang adil antara platform teknologi besar dan media, serta sosialisasi kenaikan gaji guru non-ASN.",
                                    "KPK (−2,0) banyak disebut dengan judul hampir berimbang. ESDM & Pertamina (+22,9), OJK & BEI (+22,8), Danantara (+15,9), dan Polri (+8,2) cenderung pro; Kemenkes (±0,0) dan BGN (+7,0) berimbang di judul, padahal isu kesehatan dan MBG paling diperhatikan warga.",
                                    "Kemensos (MAS +86,5) dan Kementan, Bapanas & Bulog (+55,9) sangat pro tetapi masing-masing hanya 2,2% dan 2,9% sebutan: capaian Sekolah Rakyat dan stok pangan perlu lebih banyak juru bicara."]},
       "usulan": {"title": "USULAN ANALISIS BERIKUTNYA", "items": [
           {"title": "Peta aksi 28 Oktober", "text": "Memetakan seruan aksi kampus per kota, tuntutan utama, dan respons resmi."},
           {"title": "Kabar \"BPJS dihapus\"", "text": "Melacak asal dan sebaran kabar \"BPJS dihapus\" serta klarifikasi resmi bila terbit."},
           {"title": "Harga pangan per daerah", "text": "Menyandingkan harga cabai, telur, dan beras per provinsi dengan percakapan warga."},
           {"title": "Dampak asap dan kekeringan", "text": "Menghitung gangguan penerbangan, sekolah daring, ISPA, dan desa krisis air per daerah."}]},
       "footnote": "Sumber: judul dan cuplikan berita daring 48 jam. Pangsa suara dihitung dari sebutan nama lembaga; satu berita bisa menyebut lebih dari satu lembaga."}
REK = parsed("ms_p27_28.json")
rek = lambda n, eyebrow: {"type": "rekomendasi", "ref_page": n, "header": H(eyebrow, REK[str(n)]["title"], "flag"),
                          "intro": REK[str(n)]["intro"], "cards": REK[str(n)]["cards"], "footnote": REK[str(n)]["footnote"]}
p27 = rek(27, "REKOMENDASI KOMUNIKASI BAKOM")
p28 = rek(28, "REKOMENDASI KOMUNIKASI BAKOM (LANJUTAN)")

SRC = parsed("ms_p29_31.json")
p29 = {"type": "sumber_tautan", "ref_page": 29, "intro": None, "header": H("SUMBER DAN TAUTAN", SRC["29"]["title"], "share"),
       "items": SRC["29"]["items"], "footnote": SRC["29"]["footnote"] or None}
p30 = {"type": "sumber_tautan", "ref_page": 30, "intro": None, "header": H("SUMBER DAN TAUTAN (LANJUTAN)", SRC["30"]["title"], "share"),
       "items": SRC["30"]["items"], "footnote": SRC["30"]["footnote"]}
p31 = {"type": "sumber_kredit", "ref_page": 31, "intro": None, "footnote": None, "header": H("SUMBER DAN TAUTAN (LANJUTAN)", SRC["31"]["title"], "share"),
       "photos": {"title": "FOTO TOKOH · WIKIMEDIA COMMONS", "items": SRC["31"]["photos"]},
       "logos": {"title": "LOGO MEDIA", "text": SRC["31"]["logos"]}, "data": {"title": "DATA DAN IKON", "text": SRC["31"]["data"]}}

PAGES = [p2, p3, p4] + parsed("ms_p5_9.json") + [p10, p11, p12, p13, p14, p15, p16, p17, p18, p19, p20, p21, p22, p23, p24, p25, p26, p27, p28, p29, p30, p31]

data = {
    "kind": "media_v2", "date": "2026-10-26", "date_label": "Senin, 26 Oktober 2026", "data_as_of": "26 Okt 2026, 06.30 WIB",
    "classification": "DOKUMEN INTERNAL", "title": "Media Summary", "accent": "gold",
    "cover": {"org": "BADAN KOMUNIKASI PEMERINTAH RI", "unit": "Kedeputian I — Monitoring & Narasi", "eyebrow": None,
              "title": "Media Summary", "date_label": "Senin, 26 Oktober 2026",
              "lede": "Redaksi cenderung berimbang, MAS (Media Agenda Score) +7,8, sementara reaksi publik cenderung kontra, PRS (Public Reaction Score) +32,7 s.d. −41,1. Edisi ini diperluas ke 19 isu pemerintah. Sekolah Rakyat, isu RI–Singapura, dan program rumah mendapat tanggapan positif; kritik bertumpu pada korupsi, harga pangan, MBG, kabut asap, ijazah Wapres, dan seruan aksi 28 Oktober. Kabar \"BPJS dihapus\" beredar di media sosial dan belum diklarifikasi resmi.",
              "period_note": "Cakupan: media daring (portal berita) dan media sosial. Fokus 48 jam terakhir; tren 19–26 Oktober 2026. Waktu dalam WIB."},
    "pages": PAGES,
}
Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False, indent=1))
print(len(PAGES) + 1, "pages")
