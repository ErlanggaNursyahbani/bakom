"""Writes pipeline/tests/fixtures/reports/pejabat_karhutla_26okt.json: the 26 Okt 2026 "Peta Pernyataan Pejabat Karhutla"
v2 reference (24 slides, 16:9), transcribed. Text verbatim; chart positions read off the reference images (marked)."""
import json
import os
import sys
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
CARDS = json.loads(Path(os.path.join(HERE, "pj_p8_13.json")).read_text(encoding="utf-8"))
SRC = "Data per 26 Oktober 2026, 06.15 WIB."


def num(s):
    """'−39,9*' -> (-39.9, True); '–' -> (None, False)."""
    if s in ("–", "-", ""):
        return None, False
    ind = s.endswith("*")
    return float(s.rstrip("*").replace("±", "").replace("−", "-").replace("+", "").replace(",", ".")), ind


p2 = {"type": "pj_ringkasan", "eyebrow": "Ringkasan pimpinan · 26 Okt",
      "title": "Menkes jadi sorotan utama; korban dan lahan belum padam jadi tolok ukur",
      "context": {"title": "Konteks akhir pekan (24 Okt malam–26 Okt pagi)",
                  "text": "Menkes mengklarifikasi foto memakai oksigen (\"sedang edukasi\") dan menyebut udara Palangka Raya \"tidak baik-baik saja\". Kepala BNPB menyebut 10 petugas dan relawan meninggal dan meminta evaluasi menyeluruh. Mendagri menambah Banpres Rp480 miliar untuk 44 kabupaten/kota. Menko Pangan: negara tetangga \"jangan terus menghina\"."},
      "points": [
          {"lead": "Menkes paling viral, komentar hampir seluruhnya kontra.", "text": "120 judul berita dan 8.144 unggahan percakapan; Viral Meter 100,0*. Skor reaksi komentar −87,7, PRS −39,9: klarifikasi \"edukasi\" dibaca mengelak."},
          {"lead": "Isu karhutla tetap di Krisis Prioritas.", "text": "PRS isu −30,0 (24 Okt sore −25,2), MAS −10,9, Viral Meter topik 68,8."},
          {"lead": "Angka resmi bergeser.", "text": "BNPB (24 Okt): 13.910 titik panas, 25.409 ha terbakar, 17.942 ha belum padam; 10 petugas dan relawan meninggal. Kemenhut: 317 hotspot keyakinan tinggi pada 24 Okt (dari 1.336)."},
          {"lead": "Bantuan dan penegakan berlanjut.", "text": "Banpres tambahan Rp480 miliar (total Rp1,24 triliun); Gubernur Sumsel mencabut sawit ilegal di lahan bekas karhutla; AHY: pelaku \"harus diadili\"."},
          {"lead": "Diksi berisiko baru.", "text": "Menko Pangan: \"Indonesia bisa marah\" kepada negara tetangga. Reaksi publiknya masih tipis, tetapi mudah memancing gesekan baru."}],
      "arahan": {"title": "Arahan Bakom (ringkas)", "items": [
          {"lead": "Menkes:", "text": "hentikan pembelaan soal foto; tampilkan layanan yang bisa dipakai warga hari ini."},
          {"lead": "BNPB:", "text": "satu angka korban (10) dan luas belum padam, diperbarui harian dengan jam data."},
          {"lead": "", "text": "Menko Pangan dan Kemlu satu suara: tegas tanpa \"marah\"; sampaikan lewat jalur diplomatik."},
          {"lead": "Banpres:", "text": "rincian per kabupaten dan tanggal cair agar bisa dicek warga."}]},
      "footnote": "Sumber: berita daring 24 Okt 19.00–26 Okt 06.15 WIB (judul unik), unggahan dan balasan percakapan publik pada jendela yang sama; * = estimasi. " + SRC}

p3 = {"type": "pj_perubahan", "eyebrow": "Perubahan dibanding edisi 24 Okt (Pembaruan Sore)",
      "title": "Sorotan bergeser dari penindakan ke korban, luas belum padam, dan sikap pejabat",
      "columns": [
          {"label": "BARU", "tone": "teal", "items": [
              {"title": "Klarifikasi foto oksigen Menkes", "text": "\"Sedang edukasi\", membantah sesak napas; disusul imbauan masker rapat di Palangka Raya."},
              {"title": "10 petugas dan relawan meninggal", "text": "Kepala BNPB: 6 di Bromo, 3 di Kalteng, 1 di Kalsel; evaluasi menyeluruh."},
              {"title": "Banpres tambahan Rp480 miliar", "text": "Mendagri: 44 kabupaten/kota di 7 provinsi; total Rp1,24 triliun."},
              {"title": "\"Indonesia bisa marah\"", "text": "Menko Pangan meminta negara tetangga berhenti menghina."}]},
          {"label": "MENGUAT", "tone": "red", "items": [
              {"title": "Reaksi kontra ke Menkes", "text": "Skor reaksi komentar −87,7 (24 Okt sore −85,9); Viral Meter K/L 100,0*, peringkat 1."},
              {"title": "Desakan bencana nasional", "text": "Balasan publik atas berita BNPB menagih status dan kehadiran pengambil keputusan."},
              {"title": "Penegakan di daerah", "text": "Sumsel cabut sawit ilegal di lahan bekas karhutla; AHY: pelaku \"harus diadili\"."}]},
          {"label": "MEREDA", "tone": "gold", "items": [
              {"title": "Titik panas Kalimantan", "text": "Kemenhut: Kalteng 785 → 60, Kalbar 184 → 55 (23→24 Okt); Sumsel justru naik 58 → 102."},
              {"title": "Isu \"percuma\" Menko Polkam", "text": "Tidak ada pernyataan baru; Viral Meter tidak lagi diukur."},
              {"title": "Pemberitaan Kapolri", "text": "Tidak ada data tersangka baru; 72 judul, PTS +83,3* dari judul berita saja."}]}],
      "scores": {"title": "REAKSI PUBLIK · −100 kontra s.d. +100 pro",
                 "chips": [{"label": "PRS isu karhutla", "value": "−30,0", "note": "kontra kuat · reaksi publik"},
                           {"label": "MAS isu karhutla", "value": "−10,9", "note": "intensi redaksi judul berita"}],
                 "cards": [{"who": "Menkes · PRS", "value": "−39,9 (dari −41,5)", "note": "klarifikasi oksigen dibaca mengelak"},
                           {"who": "Kepala BNPB · PRS", "value": "−2,5* (dari −0,6*)", "note": "media mendukung, warga desak status"},
                           {"who": "Isu karhutla · PRS", "value": "−30,0 (dari −25,2)", "note": "tetap Krisis Prioritas"}]},
      "footnote": "Sumber: edisi 24 Okt (Pembaruan Sore, data 24 Okt 19.00 WIB) dibanding berita dan percakapan 24 Okt 19.00–26 Okt 06.15 WIB; tidak ada edisi 25 Okt; * = data komentar tipis. " + SRC}

VM4 = [("Kemenkes", 100.0), ("Pemda (gubernur)", 91.9), ("Presiden", 78.1), ("BNPB", 77.1), ("Polri", 72.7), ("Kemenhut", 61.0),
       ("Komdigi", 60.1), ("Kemenko PM", 51.8), ("Kemendagri", 24.5), ("Kemenko IPK", 23.0), ("Kemenko Pangan", 19.2), ("Bakom", 6.1)]
T4 = """Menteri Kesehatan|−87,7|−39,9|+7,6|100,0*|
Presiden RI|−100,0*|−28,9*|+28,1|78,1*|
Kepala BNPB|−56,2*|−2,5*|+61,6|77,0*|
Gubernur Kalteng|−91,7*|−25,5*|+19,4|69,4*|
Menteri Kehutanan|−75,0*|−12,5*|+57,1|61,3*|
Menteri Komdigi|−50,0*|−13,9*|−50,0*|60,1*|
Kapolri|–|+9,4*|+83,3|55,5*|
Menko PM|–|+5,3*|+16,0|51,5*|
Gubernur Jabar|–|+11,1*|+68,3|45,4*|new
Mendagri|–|+1,4*|+25,0*|24,5*|
Menko IPK|–|−0,9*|+60,0*|23,0*|
Menko Polkam|–|±0,0*|±0,0*|22,3*|
Gubernur Sumsel|–|−7,3*|±0,0*|22,2*|
Menko Pangan|–|−6,2*|−50,0*|19,2*|
Utusan Khusus Presiden|–|−5,5*|–|18,5*|new
Gubernur Kalbar|–|+5,2*|+57,1*|15,3*|new
Menko PMK|–|−1,8*|−100,0*|14,9*|new
Menteri Hukum|–|±0,0*|–|8,9*|new
Menteri Sosial|–|−1,4*|–|7,7*|new
Menteri LH|–|+1,8*|+100,0*|7,2*|new
Kepala Bakom|–|−4,7*|–|6,1*|"""
p4 = {"type": "pj_vm", "eyebrow": "Viral Meter dan reaksi publik",
      "title": "Kemenkes, Pemda, dan Presiden teratas; kelima pejabat terukur dikritik warga",
      "bars": [{"label": l, "vm": v} for l, v in VM4], "bars_caption": "Viral Meter 0–100 (estimasi: berita + unggahan) · 24 Okt 19.00 – 26 Okt 06.15 WIB",
      "bars_note": "Viral Meter estimasi: separuh dari jumlah berita, separuh dari unggahan percakapan (skala log). Data tayangan dan interaksi tidak tersedia hari ini, jadi semua angka bertanda *. Merah > 72 = siapkan respons.",
      "table_title": "REAKSI PUBLIK PER PEJABAT · 21 PEJABAT", "columns": ["Pejabat", "Skor komentar", "PRS", "MAS", "VM"],
      "rows": [dict(zip(("pejabat", "komentar", "prs", "mas", "vm"), [r[0], *(dict(zip(("v", "ind"), num(x))) for x in r[1:5])]), new=r[5] == "new")
               for r in (ln.split("|") for ln in T4.splitlines())],
      "table_note": "Bacaan: skor komentar = % pro − % kontra (tampil bila ≥5 komentar). PRS kini dihitung untuk semua pejabat; * = komentar <30 atau berita <10 (indikatif). Nama emas = baru masuk peta di v2.",
      "footnote": "Sumber: berita daring (judul unik) dan unggahan percakapan publik 24 Okt 19.00–26 Okt 06.15 WIB; balasan publik dilabel manual, ditambah pencarian ulang percakapan publik per pejabat (26 Okt siang) pada jendela yang sama; balasan seragam dikeluarkan. " + SRC}

# p5/p6: officials with initials, PRS, VM, data class (measured / indicative / posts only / headlines only)
P6 = [  # name, initials, statements, PRS, VM, kuadran, data, catatan, new
    ("Menteri Kesehatan", "BGS", "#301–302", "−39,9", "100,0*", "Krisis Prioritas", "terukur", "Klarifikasi foto oksigen dibaca mengelak", False),
    ("Presiden RI", "PS", "diberitakan 24–25 Okt", "−28,9*", "78,1*", "Krisis Prioritas", "terukur", "Desakan status bencana nasional; tanpa pernyataan tercatat di edisi ini", True),
    ("Kepala BNPB", "KS", "#305, #306, #312", "−2,5*", "77,0*", "garis netral, zona viral", "terukur", "Media mendukung, warga menagih status", False),
    ("Gubernur Kalteng", "AS", "#311", "−25,5*", "69,4*", "Krisis Prioritas", "terukur", "Demo di kantor gubernur; konten bersama pegiat kuliner disindir", True),
    ("Menteri Kehutanan", "RJA", "#307", "−12,5*", "61,3*", "Pantau", "terukur", "Tuntutan evaluasi Menhut; ada yang membela kerja di lapangan", True),
    ("Menteri Komdigi", "MH", "#208 (23 Okt)", "−13,9*", "60,1*", "Pantau", "indikatif", "Tuduhan konten karhutla diturunkan masih beredar", True),
    ("Kapolri", "SAS", "#200 (21 Okt)", "+9,4*", "55,5*", "Peluang", "unggahan saja", "Unggahan pro bernada seragam dikeluarkan; tersisa judul berita", True),
    ("Menko PM", "MI", "#308", "+5,3*", "51,5*", "Peluang", "indikatif", "Pesantren penjaga hutan", True),
    ("Gubernur Jabar", "DM", "diberitakan 24–25 Okt", "+11,1*", "45,4*", "Peluang", "indikatif", "Ciremai padam: dipuji, sebagian menilai pencitraan", True),
    ("Mendagri", "TK", "#304", "+1,4*", "24,5*", "Peluang", "unggahan saja", "Banpres tambahan Rp480 miliar", True),
    ("Menko IPK", "AHY", "#309", "−0,9*", "23,0*", "Pantau", "indikatif", "Pelaku \"harus diadili\"", True),
    ("Menko Polkam", "DA", "#206 (23 Okt)", "±0,0*", "22,3*", "garis netral", "unggahan saja", "Pernyataan \"percuma\" (23 Okt) mereda", True),
    ("Gubernur Sumsel", "HD", "#310", "−7,3*", "22,2*", "Pantau", "indikatif", "Sawit ilegal dicabut; warga Sumsel menagih asap", True),
    ("Menko Pangan", "ZH", "#303", "−6,2*", "19,2*", "Pantau", "indikatif", "\"Indonesia bisa marah\"", True),
    ("Utusan Khusus Presiden", "HJ", "#209 (23 Okt)", "−5,5*", "18,5*", "Pantau", "indikatif", "Pernyataan 23 Okt; balasan warga mengaitkan dengan konsesi", True),
    ("Gubernur Kalbar", "RN", "diberitakan 25 Okt", "+5,2*", "15,3*", "Peluang", "unggahan saja", "Banpres tambahan untuk 4 kabupaten Kalbar", True),
    ("Menko PMK", "SG", "diberitakan 25 Okt", "−1,8*", "14,9*", "Pantau", "unggahan saja", "Menanggapi kritik anggota parlemen Malaysia", True),
    ("Menteri Hukum", "SAA", "#211 (23 Okt)", "±0,0*", "8,9*", "garis netral", "unggahan saja", "Pernyataan 23 Okt; data pemilik manfaat korporasi ke penegak hukum", True),
    ("Menteri Sosial", "SY", "diberitakan 25 Okt", "−1,4*", "7,7*", "Pantau", "unggahan saja", "Membuka peluang bansos warga terdampak asap", True),
    ("Menteri LH", "JH", "#210 (23 Okt)", "+1,8*", "7,2*", "Peluang", "judul berita saja", "Pernyataan 23 Okt; KLH segel 19 perusahaan (25 Okt)", True),
    ("Kepala Bakom", "SN", "tanpa pernyataan", "−4,7*", "6,1*", "Pantau", "indikatif", "Tanpa pernyataan baru; disebut warga dalam isu \"konspirasi\"", True),
]
SHORT = {"Menteri Kesehatan": "Menkes", "Presiden RI": "Presiden", "Kepala BNPB": "Kepala BNPB", "Gubernur Kalteng": "Gub. Kalteng",
         "Menteri Kehutanan": "Menhut", "Menteri Komdigi": "Menkomdigi", "Kapolri": "Kapolri", "Menko PM": "Menko PM", "Gubernur Jabar": "Gub. Jabar",
         "Mendagri": "Mendagri", "Menko IPK": "Menko IPK", "Menko Polkam": "Menko Polkam", "Gubernur Sumsel": "Gub. Sumsel", "Menko Pangan": "Menko Pangan",
         "Utusan Khusus Presiden": "Utusan Khusus Presiden", "Gubernur Kalbar": "Gub. Kalbar", "Menko PMK": "Menko PMK", "Menteri Hukum": "Menkum",
         "Menteri Sosial": "Mensos", "Menteri LH": "Menteri LH", "Kepala Bakom": "Kepala Bakom"}
p5 = {"type": "pj_kuadran", "eyebrow": "Peta kuadran · PRS (Public Reaction Score) × Viral Meter · 21 pejabat",
      "title": "Menkes, Presiden, dan Gubernur Kalteng masuk Krisis Prioritas bersama isu karhutla",
      "median_vm": 66.6, "median_label": "garis viral 66,6 (median topik hari ini)",
      "issue": {"label": "Isu karhutla (topik)", "prs": -30.0, "vm": 68.8},
      "points": [{"initials": ini, "label": SHORT[n], "prs": num(prs)[0], "vm": num(vm)[0], "measured": d == "terukur"}
                 for n, ini, _st, prs, vm, _k, d, *_rest in P6],
      "zoom_title": "Perbesaran: Pantau dan Peluang dekat garis netral", "zoom_below_vm": 30,
      "footnote": "Sumber: PRS dan Viral Meter isu dari berkas skor bersama 26 Okt; PRS pejabat dari balasan dan unggahan publik berlabel manual (pagi + pencarian ulang 26 Okt siang, jendela 24 Okt 19.00–26 Okt 06.15 WIB); balasan seragam dikeluarkan; * = indikatif. " + SRC}
p6 = {"type": "pj_posisi", "eyebrow": "Posisi semua pejabat di peta kuadran",
      "title": "Lima pejabat terukur, semua dikritik warga; 16 lainnya menumpuk dekat garis netral",
      "columns": ["Pejabat", "Pernyataan", "PRS", "Viral Meter", "Kuadran", "Data warga", "Catatan"],
      "rows": [{"pejabat": f"{n} ({ini})", "pernyataan": st, "prs": prs, "vm": vm, "kuadran": k, "data": d, "catatan": c, "new_point": nw}
               for n, ini, st, prs, vm, k, d, c, nw in P6],
      "note": "Bacaan: ● = baru dipetakan di v2 (pagi tidak dipetakan karena komentar <10); nama emas = baru masuk daftar pejabat. \"terukur\" = ≥10 komentar warga; \"indikatif\" = 1–9 komentar; PRS tanpa komentar hanya bersandar pada unggahan dan judul berita, sehingga mendekati 0. Pernyataan bertanggal 21–23 Okt berasal dari edisi 24 Okt sore dan masih dalam lingkup; \"diberitakan\" = pernyataan muncul di berita tetapi belum masuk daftar pernyataan kunci.",
      "footnote": "Sumber: judul berita, unggahan, dan balasan publik 24 Okt 19.00–26 Okt 06.15 WIB, berlabel manual; nomor pernyataan merujuk edisi ini (#301–#312) dan edisi 24 Okt sore (#200–#211). " + SRC}

T7 = [(301, "Budi Gunadi Sadikin · Menkes", "Klarifikasi foto oksigen: \"sedang edukasi\", bantah sesak napas", "Menekan/berbeda arah", "100,0*", 7),
      (302, "Budi Gunadi Sadikin · Menkes", "Udara Palangka Raya \"tidak baik-baik saja\"; PM2.5 sangat tinggi, pakai masker rapat", "Sejalan", "100,0*", 7),
      (303, "Zulkifli Hasan · Menko Pangan", "Negara tetangga diminta tidak terus menghina; \"Indonesia bisa marah\"", "Menekan/berbeda arah", "19,2*", 8),
      (304, "Tito Karnavian · Mendagri", "Banpres tambahan Rp480 miliar ke 44 kab/kota; total Rp1,24 triliun", "Sejalan", "24,5*", 8),
      (305, "Kristomei Sianturi · Kepala BNPB", "Tinjau TN Way Kambas: sekitar 30 ha masih terbakar; fokus keselamatan personel", "Sejalan", "77,1*", 9),
      (312, "Kristomei Sianturi · Kepala BNPB", "10 petugas dan relawan meninggal; evaluasi menyeluruh", "Perlu diselaraskan", "77,1*", 9),
      (306, "Berton S.P. Panjaitan · Plt Kapusdatinkom BNPB", "Per 24 Okt: 13.910 titik panas, 25.409 ha terbakar, 17.942 ha belum padam", "Perlu diselaraskan", "77,1*", 10),
      (307, "Kementerian Kehutanan · rilis resmi", "317 hotspot keyakinan tinggi (24 Okt), turun 1.019 titik; Sumsel naik", "Perlu diselaraskan", "61,0*", 10),
      (309, "Agus Harimurti Yudhoyono · Menko IPK", "\"Pelaku karhutla harus diadili… bumi kita hanya satu\"", "Sejalan", "23,0*", 11),
      (310, "Herman Deru · Gubernur Sumsel", "Sawit ilegal di lahan bekas karhutla dicabut; 120 ha disegel", "Sejalan", "91,9*", 11),
      (308, "Muhaimin Iskandar · Menko PM", "Pesantren didorong jadi penjaga hutan dan pencegah karhutla", "Sejalan", "51,8*", 12),
      (311, "Agustiar Sabran · Gubernur Kalteng", "Banpres tahap II Rp110 miliar ke 9 kab/kota: \"dimanfaatkan sebaik-baiknya\"", "Perlu diselaraskan", "91,9*", 12)]
p7 = {"type": "pj_daftar", "eyebrow": "Pernyataan baru 24–25 Okt", "title": "12 pernyataan kunci: 6 sejalan, 4 perlu diselaraskan, 2 menekan",
      "columns": ["#", "Penutur", "Inti", "Arah", "VM K/L", "Hlm"],
      "rows": [{"no": a, "penutur": b, "inti": c, "arah": d, "vm": e, "page": f} for a, b, c, d, e, f in T7],
      "footnote": "Sumber: berita daring terbit 25 Okt 2026 (tanggal terbit diperiksa; #301 dan #305 merujuk kegiatan 24 Okt); \"Arah\" = keselarasan dengan pesan Presiden; VM K/L = Viral Meter lembaga penutur (estimasi). " + SRC}

stmt = [{"type": "pj_pernyataan", "eyebrow": c["eyebrow"], "title": c["title"], "cards": c["cards"],
         "footnote": "Sumber: artikel berita terbit 25 Okt 2026 (tangkapan layar diambil 26 Okt pagi, dipotong pada judul dan paragraf kutipan); arah pesan dan dampak = analisis Bakom. " + SRC}
        for c in CARDS]


def komentar(eyebrow, title, trigger, clusters, split, pro_quote, comments, foot):
    return {"type": "pj_komentar", "eyebrow": eyebrow, "title": title, "trigger": trigger,
            "clusters": [{"label": l, "pct": p, "likes": k, "tone": t} for l, p, k, t in clusters],
            "split": dict(zip(("kontra", "netral", "pro", "skor"), split)), "pro_quote": pro_quote,
            "comments": [{"likes": a, "replies": b, "when": w, "text": x} for a, b, w, x in comments], "footnote": foot + " " + SRC}


p14 = komentar("Analisis komentar teratas · 1/2", "Risiko #1 · Menkes: klarifikasi foto oksigen dibaca mengelak",
               "#301 Menkes: membenarkan foto memakai oksigen, membantah sesak napas, \"sedang edukasi\" (klarifikasi 24 Okt, diberitakan 25 Okt). Komentar = balasan publik pada unggahan berita dan percakapan tentang foto tersebut.",
               [("Kontras dengan imbauan \"adaptasi\"", 29.8, 5, "kontra"), ("Klarifikasi dinilai mengelak", 27.7, 5, "kontra"),
                ("Kecewa pada pejabat secara umum", 12.8, 0, "kontra-soft"), ("Minta pejabat tinggal di Kalimantan", 10.6, 0, "kontra-soft"),
                ("Kondisi warga dan akses layanan", 8.5, 1, "kontra-soft"), ("Membela: menerima klarifikasi", 2.1, 0, "pro")],
               (89.4, 8.5, 2.1, -87.2),
               "\"oh gitu yaaa, jadi itu cuma buat ngenalin fasilitas aja. untung ada klarifikasi dari Kemenkes, biar ga salah paham gituu\" (0 suka)",
               [(5, 0, "25 Okt 16:23 WIB", "Gamungkin si pakai oksigen tanpa indikasi soalnya akan : 1. Kelebihan oksigen 2. Saluran nafas (hidung/tenggorokan) akan kering/iritasi 3. Kembung…"),
                (1, 1, "25 Okt 07:56 WIB", "Terbukti omongannya gak bisa dijadikan acuan."),
                (1, 1, "25 Okt 00:25 WIB", "Dia ngomong seenaknya... saat udah mengalami sendiri, langsung sesak nafas..."),
                (1, 1, "24 Okt 23:27 WIB", "lu aja kek gini pak menkes kok bisa bisa nya nyuruh orang buat beradaptasi dengan asap pak, T**** emang Menkes 1 ini"),
                (1, 0, "25 Okt 15:29 WIB", "Bener2 langsung dibales sama Allah perkataan menkes ini kemarin Allah 1 - 0 budi gunadi sadikin."),
                (1, 0, "25 Okt 21:39 WIB", "Baru sebentar aja udah bengek kau")],
               "Sumber: 47 balasan publik pada unggahan berita dan percakapan tentang foto oksigen Menkes, 24 Okt 22:55–26 Okt 06:02 WIB (jumlah suka kecil, 0–5). Tema dari pembacaan manual; satu komentar bisa masuk lebih dari satu tema. Teks komentar asli, kata kasar dan nama platform disamarkan.")
p16 = komentar("Analisis komentar teratas · 2/2", "Risiko #2 · Kepala BNPB: 10 korban dan desakan status bencana nasional",
               "#312 Kepala BNPB: evaluasi menyeluruh setelah 10 petugas dan relawan meninggal (25 Okt), bersama #305 tinjauan TN Way Kambas. Komentar = balasan publik pada unggahan tentang status bencana dan Way Kambas.",
               [("Pengambil keputusan diminta hadir", 25.0, 22, "kontra"), ("Duka dan dukungan untuk petugas", 25.0, 2, "kontra"),
                ("Tuduhan korupsi dan pembiaran", 18.8, 1, "kontra-soft"), ("Desak status bencana nasional", 18.8, 15, "kontra-soft"),
                ("Membela kerja aparat", 12.5, 0, "pro")],
               (62.5, 31.2, 6.2, -56.2),
               "\"lah itu damkar etc kan bagian pemerintah bg, ya gak mungkin lah presiden yg turun langsung madamin api, kalo lu bilang p\" (0 suka)",
               [(13, 1, "25 Okt 19:51 WIB", "Jelas bencana nasional lah udh berbulan bulan api bukannya padam malah makin meluas upaya pemerintah buat madamin api apa ?? Gaada action sm sekali…"),
                (12, 0, "25 Okt 13:04 WIB", "Yg masalah bukan yg kerja di lapangan tp pengambil keputusan. Ibarat 100 org udah siap maju, tp pemimpinnya bilang, 50 aja yg turun, selain itu ga …"),
                (9, 0, "25 Okt 20:33 WIB", "Kalau Presiden dan semua kabinetnya berkantor minimal 30 hari di Kalimantan, jamgan di ruangan ber-AC dan ada filter udara. Harus mau merasakan apa…"),
                (2, 0, "25 Okt 20:00 WIB", "BENCANA NASIONAL!!!! ASAPNYA JUGA MENYEBAR KE PULAU LAIN. MANADO UDAH GAK PERNAH BIRU LANGITNYA KRN TERTUTUP ASAP"),
                (1, 0, "25 Okt 18:28 WIB", "Malu didepan presiden? Masa didepan rakyat sendiri ga malu"),
                (1, 0, "25 Okt 10:58 WIB", "Those who let this happen cannot escape the consequences of their actions. They, too, will burn in the fire.")],
               "Sumber: 16 balasan publik pada unggahan tentang status bencana dan Way Kambas, 25 Okt 10:18–26 Okt 02:19 WIB; data tipis, skor indikatif. Tema dari pembacaan manual; satu komentar bisa masuk lebih dari satu tema. Teks komentar asli, kata kasar dan nama platform disamarkan.")


def respons(eyebrow, title, lead_label, lead, tuntutan, kontra, replies, do, dont, bingkai):
    return {"type": "pj_respons", "eyebrow": eyebrow, "title": title, "lead_label": lead_label, "lead": lead,
            "tuntutan": tuntutan, "kontra": [{"claim": a, "text": b} for a, b in kontra],
            "kontra_note": "Proyeksi berbasis tema komentar, bukan tuduhan kepada pihak tertentu.",
            "replies": replies, "do": do, "dont": dont, "bingkai": bingkai,
            "footnote": "Sumber: komentar dan balasan publik (halaman sebelumnya); fakta balasan dari pernyataan resmi #301–#312 dan rilis BNPB/Kemenhut 25 Okt. " + SRC}


p15 = respons("Analisis komentar teratas · lanjutan", "Menkes: publik menagih empati dan layanan, bukan klarifikasi", "Kenapa dua pernyataan ini:",
              "risiko = Viral Meter K/L × bobot arah pesan (menekan 1,0; perlu diselaraskan 0,6; sejalan 0,3). #301 Kemenkes 100,0 · #311 Pemda 55,1 (komentar terkait hanya 6, tidak dianalisis) · #312 BNPB 46,3.",
              ["Konsisten dengan imbauan sendiri: kontras dengan ajakan \"beradaptasi\" dengan asap (29,8% komentar).", "Klarifikasi dinilai mengelak, bukan menjawab (27,7%).",
               "Pejabat diminta merasakan langsung: tinggal di Kalimantan (10,6%).", "Akses layanan dan kondisi warga (8,5%)."],
              [("\"Pejabat pakai oksigen, warga disuruh adaptasi\"", "Foto dan imbauan lama mudah dirangkai menjadi satu gambar perbandingan."),
               ("\"Klarifikasi = pencitraan\"", "Kata \"edukasi\" diolok sebagai alasan; memicu tuntutan minta maaf."),
               ("\"Kemenkes tidak siap\"", "Kekecewaan pada Menkes bisa melebar ke layanan kesehatan di Kalteng.")],
              ["\"Udara Palangka Raya memang tidak baik-baik saja. Pakai masker rapat; rumah oksigen dan puskesmas siaga 24 jam.\"",
               "\"Daftar rumah oksigen dan nomor layanan per kabupaten kami umumkan hari ini.\"", "\"Kami mendengar kritik warga dan memperbaiki cara kami menyampaikan pesan.\""],
              "Akui kritik dengan singkat; arahkan perhatian ke layanan yang bisa dipakai warga; libatkan tenaga kesehatan daerah sebagai juru bicara.",
              "Mengulang penjelasan soal foto; membalas komentar warga satu per satu; memakai kata \"adaptasi\".",
              "\"Udara buruk, layanan siaga\": empati dulu, lalu alamat layanan.")
p17 = respons("Analisis komentar teratas · lanjutan", "BNPB: publik menagih kehadiran pengambil keputusan dan status bencana", "Catatan:",
              "ada suara yang membela kerja petugas di lapangan (12,5%); modal untuk pesan penghormatan kepada petugas. 8 balasan seragam dikeluarkan dari skor.",
              ["Pengambil keputusan diminta hadir, bukan hanya petugas lapangan (25% komentar, 12 suka teratas).", "Duka dan dukungan untuk petugas (25%).",
               "Status bencana nasional segera ditetapkan (18,8%).", "Dugaan korupsi dan pembiaran diusut (18,8%)."],
              [("\"Petugas gugur, pemimpin di ruang AC\"", "Korban petugas dirangkai dengan tuntutan Presiden dan kabinet berkantor di Kalimantan."),
               ("\"Status ditahan, api meluas\"", "Angka 17.942 ha belum padam dipakai sebagai bukti untuk mendesak bencana nasional."),
               ("\"Angka korban berubah-ubah\"", "6, 9, lalu 10 korban bisa dibaca sebagai data yang tidak terkendali.")],
              ["\"Sepuluh petugas dan relawan gugur. Kami berduka; santunan dan perlindungan keluarga ditanggung negara.\"",
               "\"Per 24 Okt, 17.942 ha belum padam; Kalteng jadi prioritas dengan tambahan pasukan dan pesawat.\"", "\"Indikator status bencana kami buka per provinsi beserta posisinya hari ini.\""],
              "Duka dan santunan lebih dulu; satu angka korban dengan wilayah; buka indikator status bencana per provinsi.",
              "Menjawab desakan dengan \"ada indikatornya\" tanpa angka; membiarkan angka korban berbeda antarlembaga.",
              "\"Hormati yang gugur, tuntaskan api\": satu angka, satu komando, indikator terbuka.")

p18 = {"type": "pj_klaster", "eyebrow": "Peta klaster · 26 Okt", "title": "Kesehatan dan korban jadi medan utama; penegakan bergeser ke daerah",
       "clusters": [
           {"title": "Kesehatan dan bantuan", "tone": "red", "status": "Menekan · sorotan pada Menkes",
            "items": ["Menkes: klarifikasi foto oksigen; udara Palangka Raya \"tidak baik-baik saja\".", "Banpres tambahan Rp480 miliar (total Rp1,24 triliun).", "Kalteng: Banpres tahap II Rp110 miliar ke 9 kab/kota."]},
           {"title": "Status kebakaran dan korban", "tone": "gold", "status": "Menekan · angka bergeser",
            "items": ["10 petugas dan relawan meninggal; evaluasi menyeluruh.", "BNPB: 17.942 ha belum padam; Kalteng prioritas.", "Kemenhut: 317 hotspot keyakinan tinggi; Sumsel naik."]},
           {"title": "Penegakan dan pencegahan", "tone": "teal", "status": "Menegaskan · bergeser ke daerah",
            "items": ["AHY: pelaku \"harus diadili\".", "Gubernur Sumsel: sawit ilegal di lahan bekas karhutla dicabut, 120 ha disegel.", "Cak Imin: pesantren jadi penjaga hutan."]},
           {"title": "Hubungan dengan negara tetangga", "tone": "navy", "status": "Berisiko memanas",
            "items": ["Menko Pangan: \"Indonesia bisa marah\".", "Belum ada pernyataan baru Kemlu atau Menko Polkam.", "Reaksi publik masih tipis, tetapi mudah dikutip media luar negeri."]}],
       "footnote": "Sumber: pernyataan pejabat dan rilis K/L yang diberitakan 25 Okt 2026. " + SRC}

p19 = {"type": "pj_angka", "eyebrow": "Angka resmi terbaru dan selisih", "title": "Pakai angka resmi terbaru dengan jam data; korban kini 10, bukan 6 atau 9",
       "columns": ["Angka", "Terbaru (resmi)", "Sumber resmi", "Selisih yang beredar"],
       "rows": [{"angka": a, "terbaru": b, "sumber": c, "selisih": d} for a, b, c, d in [
           ("Korban jiwa petugas dan relawan", "10 orang: 6 Bromo (TNBTS), 3 Kalteng, 1 Kalsel", "Kepala BNPB, 25 Okt", "Edisi 24 Okt: 6 relawan di Bromo (BNPB); Ketua DPR 23 Okt: 9 petugas/relawan."),
           ("Titik panas dan hotspot", "BNPB: 13.910 titik panas (per 24 Okt 15.00 WIB) · Kemenhut: 317 hotspot keyakinan tinggi (24 Okt)", "BNPB; Kemenhut, 25 Okt", "Beda definisi: akumulasi titik panas (BNPB) vs hotspot harian keyakinan tinggi (Kemenhut). Sebutkan definisinya."),
           ("Luas terbakar dan belum padam", "25.409 ha terbakar; 17.942 ha belum padam (Kalteng 13.944 ha; 11.786 ha belum padam)", "BNPB, per 24 Okt 15.00 WIB", "Edisi 24 Okt: Kalimantan 18.973 ha + Sumatra 2.431 ha (BNPB 23 Okt). Judul lain menyebut Sumsel 233 ribu ha (tidak terverifikasi)."),
           ("Bantuan Presiden (Banpres)", "Rp1,24 triliun: Rp760 miliar (7 Sep) + Rp480 miliar ke 44 kab/kota di 7 provinsi", "Mendagri, 25 Okt", "Kalteng tahap II Rp110 miliar ke 9 kab/kota (Gubernur Kalteng); Kalbar Rp240 miliar (edisi 24 Okt)."),
           ("Tersangka", "243 orang dan 13 korporasi (data 20 Okt)", "Kapolri, Sidang Kabinet 21 Okt", "Unggahan yang beredar menyebut 243 individu + 14 korporasi (257 total). Pakai angka Polri."),
           ("TN Way Kambas", "±30 ha masih terbakar (24 Okt); 7.000 ha terdampak, 21 kejadian 2026", "Kepala BNPB, 24 Okt", "Edisi 24 Okt: ±40 ha belum padam (23 Okt).")]],
       "arahan": "satu lembar angka harian (BNPB untuk luas, korban, dan titik panas; Kemenhut untuk hotspot; Polri untuk tersangka), selalu dengan jam data dan definisi.",
       "footnote": "Sumber: rilis dan pernyataan resmi BNPB, Kemenhut, Kemendagri, Polri yang diberitakan 21–25 Okt; angka pembanding dari edisi sebelumnya dan judul berita. " + SRC}

p20 = {"type": "pj_divider", "eyebrow": "", "title": "Analisis Situasi", "lead": "Tiga cara membaca persepsi karhutla hari ini:",
       "items": [{"term": "MAS (Media Agenda Score)", "text": "Ke mana arah redaksi kanal berita: mendukung atau mengkritik pemerintah."},
                 {"term": "PRS (Public Reaction Score)", "text": "Bagaimana warga bereaksi terhadap pejabat, dari komentar dan unggahan."},
                 {"term": "PTS (Perception Total Score)", "text": "Gabungan keduanya: separuh dari media, separuh dari publik."}]}

# p21: outlet positions read off the reference chart (estimates)
CH21 = [("Tribun Network", 15.8, 90, 76), ("ANTARA", 23.1, 77, 40), ("Kompas.com", 23.1, 68, 30), ("RRI", 44.8, 70.5, 26), ("detikcom", 12.5, 67, 22),
        ("Inilah.com", 11, 61, 14), ("VIVA", 15, 63, 16), ("RMOL", 13, 57, 12), ("JPNN", 18, 51.5, 11), ("Media Indonesia", 27, 51.5, 11),
        ("KompasTV", 36.5, 51.5, 11), ("Jawa Pos", 36.5, 51.5, 11), ("Okezone", 36.5, 51.5, 11), ("Koran Jakarta", 50, 49.5, 10), ("SINDOnews", 61.5, 54.5, 12),
        ("Harian Terbit", 10, 49.5, 10), ("Metro TV", 22.5, 47.5, 10), ("CNN Indonesia", 0, 47.5, 10), ("Disway", -11.1, 47.5, 10), ("ArahPublik", -33.3, 47.5, 10)]
p21 = {"type": "pj_mas", "eyebrow": "MAS (Media Agenda Score) · sudut pandang media dan agendanya",
       "title": "Kanal besar cenderung mendukung; kritik redaksi kecil dan jangkauannya terbatas",
       "points": [{"label": l, "mas": m, "vm": v, "judul": j} for l, m, v, j in CH21], "median_vm": 66.6, "median_label": "garis viral 66,6 (median topik hari ini)",
       "reading": {"title": "Cara membaca", "text": "MAS = selisih judul berita yang mendukung dan yang mengkritik pemerintah, dari −100 sampai +100. Kanan berarti redaksi mendukung, kiri berarti mengkritik. Makin tinggi titiknya, makin banyak judul kanal itu (estimasi). Besar titik = jumlah judul."},
       "findings_title": "Temuan",
       "findings": ["Tribun Network paling banyak memberitakan (76 judul, MAS +15,8), disusul ANTARA (+23,1), RRI (+44,8), dan Kompas.com (+23,1).",
                    "Hanya ArahPublik (−33,3) dan Disway (−11,1) cenderung kritis; CNN Indonesia netral. Ketiganya di bawah garis viral."],
       "conclusion": "Artinya: MAS isu karhutla −10,9 terutama berasal dari judul soal foto oksigen Menkes di banyak kanal, bukan dari kanal yang konsisten kritis.",
       "footnote": "Sumber: 20 kanal dengan ≥9 judul karhutla, 24 Okt 19.00–26 Okt 06.15 WIB; Viral Meter kanal hanya dari volume judul (estimasi). " + SRC}

T22 = """Kapolri|SAS|+83,3|+9,4|0%|+83,3*|+49,3|
Gubernur Jabar|DM|+68,3|+11,1|7%|+64,5*|+44,0|new
Kepala BNPB|KS|+61,6|−2,5|27%|+44,5*|+53,0*|
Menteri Kehutanan|RJA|+57,1|−12,5|20%|+43,2*|+13,3|
Menko PM|MI|+16,0|+5,3|2%|+15,9*|+4,7*|
Presiden RI|PS|+28,1|−28,9|25%|+13,9*|+3,5|
Gubernur Kalteng|AS|+19,4|−25,5|20%|+10,5*|−8,3|
Menko IPK|AHY|+10,0|−0,9|2%|+9,8*|–|
Gubernur Kalbar|RN|+9,5|+5,2|0%|+9,5*|+6,6*|new
Menteri LH|JH|+9,1|+1,8|0%|+9,1*|–|new
Mendagri|TK|+7,1|+1,4|0%|+7,1*|–|
Menteri Sosial|SY|±0,0|−1,4|0%|±0,0*|+55,6*|new
Menteri Hukum|SAA|±0,0|±0,0|0%|±0,0*|+10,7*|new
Menko Polkam|DA|±0,0|±0,0|0%|±0,0*|+0,7|
Kepala Bakom|SN|±0,0|−4,7|2%|−0,1*|±0,0*|
Utusan Khusus Presiden|HJ|±0,0|−5,5|3%|−0,2*|+4,1*|new
Gubernur Sumsel|HD|±0,0|−7,3|3%|−0,2*|–|
Menko Pangan|ZH|−8,3|−6,2|2%|−8,3*|–|
Menko PMK|SG|−9,1|−1,8|0%|−9,1*|+7,0*|new
Menteri Komdigi|MH|−14,3|−13,9|13%|−14,2*|−39,0|
Menteri Kesehatan|BGS|+7,6|−39,9|50%|−16,1|+1,0|"""
p22 = {"type": "pj_pts", "eyebrow": "PTS (Perception Total Score) · gabungan media dan publik",
       "title": "Menkes dan Menkomdigi terendah; Kapolri dan Gub. Jabar tertinggi dari judul berita",
       "columns": ["Pejabat", "MAS", "PRS", "Bobot PRS", "PTS", "24 Okt"],
       "rows": [{"pejabat": r[0], "initials": r[1], "mas": num(r[2])[0], "prs": num(r[3])[0], "bobot": r[4],
                 "pts": num(r[5])[0], "pts_ind": num(r[5])[1], "prev": num(r[6])[0], "prev_ind": num(r[6])[1], "new": r[7] == "new"}
                for r in (ln.split("|") for ln in T22.splitlines())],
       "axis_label": "PTS (Perception Total Score): −100 s.d. +100",
       "note": "Cara membaca: PTS = separuh MAS pejabat dan separuh PRS. Komentar warga <30: bobot PRS dikurangi, sisanya ke MAS (*). Judul berita <10: MAS disusutkan ke 0. Nama emas = baru di v2.",
       "footnote": "Sumber: judul berita yang menyebut pejabat dan balasan publik berlabel manual, 24 Okt 19.00–26 Okt 06.15 WIB; kolom 24 Okt = edisi Pembaruan Sore; Kepala Bakom tanpa pernyataan baru, tetap dihitung dari reaksi warga. " + SRC}

p23 = {"type": "pj_arahan", "eyebrow": "Arahan per pejabat", "title": "Menkes berempati, BNPB satu angka, Presiden menjawab soal status bencana",
       "columns": ["Pejabat", "Arahan singkat", "Kapan"],
       "rows": [{"pejabat": a, "arahan": b, "kapan": c} for a, b, c in [
           ("Menkes", "Berhenti membela foto; umumkan rumah oksigen, masker, dan layanan gratis per kabupaten.", "Hari ini"),
           ("Kepala BNPB", "Satu angka korban (10) dengan wilayah; santunan dan SOP keselamatan; indikator status bencana per provinsi.", "Hari ini"),
           ("Menko Pangan", "Ganti \"marah\" dengan ajakan kerja sama; selaraskan dengan Kemlu sebelum bicara soal negara tetangga.", "≤ 24 jam"),
           ("Mendagri", "Daftar 44 kabupaten/kota penerima Banpres, nilai, dan tanggal cair.", "≤ 24 jam"),
           ("Menteri Kehutanan", "Jelaskan beda hotspot keyakinan tinggi dan titik panas BNPB; sorot Sumsel yang naik.", "≤ 24 jam"),
           ("Gubernur Kalteng", "Laporkan pemakaian Banpres per kabupaten; hadir menemui warga, hindari konten hiburan.", "Hari ini"),
           ("Gubernur Sumsel", "Umumkan luas lahan yang disegel per kabupaten dan proses hukumnya.", "Pekan ini"),
           ("Menko IPK", "Sertakan angka perkara karhutla yang sudah ke pengadilan.", "Pekan ini"),
           ("Menko PM", "Sambungkan ajakan pesantren dengan program pencegahan yang sudah berjalan.", "Pekan ini"),
           ("Kapolri", "Pembaruan tersangka dengan tanggal data; luruskan angka korporasi yang beredar.", "≤ 24 jam"),
           ("Presiden", "Kritik terarah ke status bencana nasional: jelaskan indikator status dan kehadiran pengambil keputusan di lapangan.", "Hari ini"),
           ("Menteri Komdigi", "Buka data permintaan penurunan konten terkait karhutla agar tuduhan tidak terus beredar.", "≤ 24 jam")]],
       "footnote": "Sumber: analisis Bakom atas pernyataan #301–#312 dan balasan publik 24–26 Okt. " + SRC}

p24 = {"type": "pj_sumber", "eyebrow": "Sumber", "title": "Artikel berita yang dikutip di edisi ini (terbit 25 Okt 2026)",
       "items": [{"no": c["no"], "outlet": c["outlet"], "text": t, "url": "https://" + c["domain"]}
                 for c, t in ((next(x for p in CARDS for x in p["cards"] if x["no"] == r[0]), r[2]) for r in T7)],
       "data": "Data: berita daring 24 Okt 19.00–26 Okt 06.15 WIB (1.150 judul unik, tanggal terbit diperiksa; artikel lama dikeluarkan). Hitungan unggahan percakapan per K/L pada jendela yang sama. Balasan publik dilabel manual, ditambah pencarian ulang percakapan per pejabat pada jendela yang sama (26 Okt siang); balasan dan unggahan seragam dikeluarkan. Data tayangan dan interaksi tidak tersedia, jadi Viral Meter bertanda * (estimasi). PRS, MAS, dan Viral Meter isu karhutla dari berkas skor bersama 26 Okt. Semua waktu WIB."}

PAGES = [p2, p3, p4, p5, p6, p7, *stmt, p14, p15, p16, p17, p18, p19, p20, p21, p22, p23, p24]
data = {"kind": "pejabat", "date": "2026-10-26", "date_label": "Senin, 26 Oktober 2026", "data_as_of": "26 Oktober 2026, 06.15 WIB",
        "classification": "TERBATAS", "title": "Peta Pernyataan Pejabat Karhutla", "params": {"issue": "karhutla"},
        "cover": {"title": "Peta Pernyataan Pejabat Karhutla", "subtitle": "Rinci per Pernyataan · dengan Analisis Situasi",
                  "lede": "Klarifikasi foto oksigen Menkes jadi pemicu reaksi terbesar akhir pekan ini. BNPB mencatat 10 petugas dan relawan meninggal dan 17.942 ha lahan belum padam, sementara Kemenhut melaporkan hotspot turun ke 317. Bantuan Presiden bertambah Rp480 miliar; pernyataan \"Indonesia bisa marah\" menambah risiko diplomatik.",
                  "data_line": "Data per Senin, 26 Oktober 2026, pukul 06.15 WIB · berita 24 Okt 19.00–26 Okt 06.15 · v2: peta kuadran 21 pejabat",
                  "audience": "Untuk Kepala Bakom dan pimpinan K/L"},
        "pages": PAGES}
Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False, indent=1))
print(len(PAGES) + 1, "pages")
