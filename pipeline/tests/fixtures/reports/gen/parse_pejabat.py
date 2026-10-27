"""Peta Pernyataan Pejabat p8-p13: statement cards, from pdftotext -raw."""
import json
import re
import sys
from pathlib import Path

S = sys.argv[1]
HEADLINES = {
    301: "Menkes Budi Gunadi Pakai Oksigen Usai Tinjau Karhutla, Bantah Sesak Napas: Saya Sedang Edukasi",
    302: "Menkes Budi Soroti Bahaya Polusi PM2.5 di Palangka Raya",
    303: "Menko Zulkifli Respons Komplain Negara Jiran soal Karhutla: Indonesia Bisa Marah",
    304: "Mendagri Bantuan Presiden Rp1,24 Triliun untuk Karhutla Disalurkan ke 44 Kabupaten-Kota",
    305: "Kepala BNPB Pantau Kebakaran TN Way Kambas, 30 Hektar Masih Terbakar",
    312: "Kepala BNPB Letjen TNI Kristomei Sianturi Pastikan Evaluasi Menyeluruh Usai Petugas Gugur",
    306: "BNPB: 17.942 Hektare Lahan Karhutla Masih Belum Padam, Kalteng Jadi Prioritas",
    307: "Kabar Baik! Hotspot Karhutla Menurun 1.019 Titik, Kemenhut Perkuat Operasi Pemadaman dan Perlindungan Satwa",
    309: "AHY Tegaskan Pelaku Karhutla Harus Diadili",
    310: "Herman Deru minta tanaman sawit ilegal di lahan bekas karhutla dicabut",
    308: "Cak Imin Dorong Pesantren Jadi Penjaga Hutan dan Pencegah Karhutla",
    311: "Pesan Penting Gubernur Kalteng Agustiar, Soal Banpres Tahap II Rp110 Miliar",
}
pages = []
for n in range(8, 14):
    L = [l.strip() for l in Path(f"{S}/pp/t{n}.txt").read_text(encoding="utf-8").split("\n") if l.strip()]
    L = [l for l in L if not l.startswith(("Bakom RI - Kedeputian", "Sumber: artikel berita terbit"))]
    eyebrow, title = L[0], L[1]
    cards, i = [], 2
    while i < len(L):
        if i + 1 < len(L) and re.match(r"^#\d{3} ", L[i + 1]):
            tag = L[i]; m = re.match(r"^#(\d{3}) (.*)$", L[i + 1])
            no, name = int(m.group(1)), m.group(2)
            role = L[i + 2]; arah = L[i + 3]; vm = L[i + 4].replace("Viral Meter K/L ", "")
            j = i + 5; text = []
            while not L[j].startswith("Tangkapan layar berita"):
                text.append(L[j]); j += 1
            src = L[j].replace("Tangkapan layar berita · ", "").rstrip(" ↗"); outlet, domain = src.split(" · ")
            j += 2; pos = []
            while L[j] != "DAMPAK NEGATIF":
                pos.append(L[j]); j += 1
            j += 1; neg = []
            while not L[j].startswith("Arahan Bakom:"):
                neg.append(L[j]); j += 1
            ar = [L[j].replace("Arahan Bakom: ", "")]; j += 1
            while j < len(L) and not (j + 1 < len(L) and re.match(r"^#\d{3} ", L[j + 1])):
                ar.append(L[j]); j += 1
            cards.append({"no": no, "tag": tag, "name": name, "role": role, "arah": arah, "vm": vm,
                          "text": " ".join(text).replace(" → → → → →", "").replace("785 60", "785 → 60").replace("184 55", "184 → 55").replace("46 9", "46 → 9").replace("30 0;", "30 → 0;").replace("58 102", "58 → 102"),
                          "headline": HEADLINES[no], "outlet": outlet, "domain": domain,
                          "positif": " ".join(pos), "negatif": " ".join(neg), "arahan": " ".join(ar)})
            i = j
        else:
            i += 1
    pages.append({"eyebrow": eyebrow, "title": title, "cards": cards})
Path(f"{S}/pj_p8_13.json").write_text(json.dumps(pages, ensure_ascii=False, indent=1))
for p in pages:
    print(p["eyebrow"], [(c["no"], c["tag"], c["arah"], c["vm"], c["outlet"], c["arahan"][-30:]) for c in p["cards"]])
