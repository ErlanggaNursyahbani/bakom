"""Writes pipeline/tests/fixtures/reports/media_v2_26okt.json: the 26 Okt 2026 Media Summary v2 reference,
transcribed (text verbatim; bar splits on p3 read off the chart). Built page by page; see PAGES at the bottom."""
import json
import sys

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

PAGES = [p2, p3, p4]

data = {
    "kind": "media_v2", "date": "2026-10-26", "date_label": "Senin, 26 Oktober 2026", "data_as_of": "26 Okt 2026, 06.30 WIB",
    "classification": "DOKUMEN INTERNAL", "title": "Media Summary", "accent": "gold",
    "cover": {"org": "BADAN KOMUNIKASI PEMERINTAH RI", "unit": "Kedeputian I — Monitoring & Narasi", "eyebrow": None,
              "title": "Media Summary", "date_label": "Senin, 26 Oktober 2026",
              "lede": "Redaksi cenderung berimbang, MAS (Media Agenda Score) +7,8, sementara reaksi publik cenderung kontra, PRS (Public Reaction Score) +32,7 s.d. −41,1. Edisi ini diperluas ke 19 isu pemerintah. Sekolah Rakyat, isu RI–Singapura, dan program rumah mendapat tanggapan positif; kritik bertumpu pada korupsi, harga pangan, MBG, kabut asap, ijazah Wapres, dan seruan aksi 28 Oktober. Kabar \"BPJS dihapus\" beredar di media sosial dan belum diklarifikasi resmi.",
              "period_note": "Cakupan: media daring (portal berita) dan media sosial. Fokus 48 jam terakhir; tren 19–26 Oktober 2026. Waktu dalam WIB."},
    "pages": PAGES,
}
json.dump(data, open(sys.argv[1], "w"), ensure_ascii=False, indent=1)
print(len(PAGES) + 1, "pages")
