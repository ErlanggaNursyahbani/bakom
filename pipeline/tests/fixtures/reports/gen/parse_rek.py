"""Media v2 p27-p28 rekomendasi cards from pdftotext -raw."""
import json
import re
import sys
from pathlib import Path

S = sys.argv[1]
SKIP = re.compile(r"^(Media Summary|DOKUMEN INTERNAL|Tidak untuk disebarluaskan|Senin, 26 Oktober 2026|BAKOM RI - Kedeputian)")
FIELDS = {"Tujuan": "tujuan", "Pesan kunci": "pesan_kunci", "Kanal/media": "kanal", "Juru bicara": "juru_bicara", "Waktu (WIB)": "waktu", "KPI": "kpi"}
out = {}
for n in (27, 28):
    L = [l.strip() for l in Path(f"{S}/ms/t{n}.txt").read_text(encoding="utf-8").split("\n") if l.strip() and not SKIP.match(l.strip())][1:]
    title, cards, cur, key, intro, foot = [], [], None, None, [], []
    i = 0
    while not re.search(r"Prioritas (Tinggi|Sedang|Rendah)$", L[i]) and not L[i].startswith("Versi lengkap"):
        title.append(L[i]); i += 1
    while not re.search(r"Prioritas (Tinggi|Sedang|Rendah)$", L[i]):
        intro.append(L[i]); i += 1
    for l in L[i:]:
        if l.startswith("Rekomendasi ini bahan") or foot:
            foot.append(l); continue
        m = re.match(r"^(.*) (Prioritas (?:Tinggi|Sedang|Rendah))$", l)
        if m:
            cur = {"cluster": m.group(1), "priority": m.group(2)}; cards.append(cur); key = None; continue
        f = next((k for k in FIELDS if l.startswith(k + ":")), None)
        if f:
            key = FIELDS[f]; cur[key] = l[len(f) + 1:].strip()
        else:
            cur[key] += " " + l
    out[n] = {"title": " ".join(title), "intro": " ".join(intro) or None, "cards": cards, "footnote": " ".join(foot)}
Path(f"{S}/ms_p27_28.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
for n, p in out.items():
    print(n, p["title"][:60], p["intro"] and p["intro"][:50], [(c["cluster"], c["priority"], sorted(c)) for c in p["cards"]][:2], len(p["cards"]))
