"""Media v2 p17 (klaster per tokoh per bulan) and p18-19 (profil tokoh) from pdftotext -raw."""
import json
import re
import sys
from pathlib import Path

S = sys.argv[1]
SKIP = re.compile(r"^(Media Summary|DOKUMEN INTERNAL|Tidak untuk disebarluaskan|Senin, 26 Oktober 2026|BAKOM RI - Kedeputian)")
lines = lambda n: [l.strip() for l in Path(f"{S}/ms/t{n}.txt").read_text(encoding="utf-8").split("\n") if l.strip() and not SKIP.match(l.strip())]

def score(tok):
    ind = tok.endswith("*"); t = tok.rstrip("*").replace("±", "").replace("−", "-").replace(",", ".")
    return float(t), ind

# p17
L = lines(17)
i = L.index("Tokoh Bulan 1 · 30 Jul–28 Agu Bulan 2 · 29 Agu–27 Sep Bulan 3 · 28 Sep–26 Okt") + 1
rows = []
CELL = re.compile(r"^(\d+)% (.+) ([+−±][\d,]+\*?)$")
while not L[i].startswith("CARA MEMBACA"):
    name = L[i]; cells = []
    for k in range(9):
        m = CELL.match(L[i + 1 + k]); v, ind = score(m.group(3))
        cells.append({"pct": int(m.group(1)), "klaster": m.group(2), "mas": v, "ind": ind})
    rows.append({"tokoh": name, "months": [cells[0:3], cells[3:6], cells[6:9]]}); i += 10
j = i + 1; notes = []
while not L[j].startswith("MAS per klaster"):
    if L[j].startswith("•"): notes.append(L[j][1:].strip())
    else: notes[-1] += " " + L[j]
    j += 1
p17 = {"rows": rows, "notes": [dict(zip(("lead", "text"), n.split(": ", 1))) for n in notes],
       "footnote": " ".join(L[j:])}

# p18-19
def profiles(n):
    L = lines(n)[1:]
    title = []
    while L[2] != "Bulan 1":  # a card starts with jabatan, holder, "Bulan 1"
        title.append(L.pop(0))
    cards, foot = [], []
    k = 0
    while k < len(L):
        if L[k].startswith("Profil = "):
            foot = L[k:]; break
        jab = L[k]; holder = L[k + 1]
        if holder.endswith("→"):  # two holders: the text layer prints them out of order
            holder = {"Kepala Bakom": "Qodari → Syahganda Nainggolan (dilantik 2 Okt)",
                      "Menkeu": "Purbaya Yudhi Sadewa → Suahasil Nazara (dilantik 14 Sep)"}[jab]
        k += 2
        months = []
        for _ in range(3):
            v, ind = score(L[k + 1].replace("MAS ", "")); months.append({"mas": v, "ind": ind}); k += 2
        klaster = L[k].replace("Klaster utama: ", ""); k += 1
        while not klaster.endswith("%"):
            klaster += " " + L[k]; k += 1
        body = []
        while L[k] != "JUDUL KUNCI":
            body.append(L[k]); k += 1
        k += 1
        heads = []
        while k < len(L) and L[k].startswith(("Kontra ", "Pro ")):
            tone, t = L[k].split(" ", 1); k += 1
            while not re.search(r"· buka berita$", L[k]):
                t += (" " if not t.endswith("-") else "") + L[k]; k += 1
            meta = L[k].replace(" · buka berita", ""); k += 1
            heads.append({"tone": tone, "title": t, "meta": meta})
        cards.append({"jabatan": jab, "holder": holder, "months": months, "klaster": klaster, "text": " ".join(body), "headlines": heads})
    return {"title": " ".join(title), "cards": cards, "footnote": " ".join(foot)}

Path(f"{S}/ms_p17_19.json").write_text(json.dumps({"p17": p17, "p18": profiles(18), "p19": profiles(19)}, ensure_ascii=False, indent=1))
d = json.loads(Path(f"{S}/ms_p17_19.json").read_text(encoding="utf-8"))
print(len(d["p17"]["rows"]), [r["tokoh"] for r in d["p17"]["rows"]], len(d["p17"]["notes"]))
for k in ("p18", "p19"):
    print(k, d[k]["title"][:60], [(c["jabatan"], c["holder"][:20], [m["mas"] for m in c["months"]], c["klaster"][:30], len(c["headlines"])) for c in d[k]["cards"]])
