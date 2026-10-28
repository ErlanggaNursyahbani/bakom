"""Media v2 p29-p31 (sumber dan tautan, kredit) from pdftotext -raw."""
import json
import re
import sys
from pathlib import Path

S = sys.argv[1]
SKIP = re.compile(r"^(Media Summary|DOKUMEN INTERNAL|Tidak untuk disebarluaskan|Senin, 26 Oktober 2026|BAKOM RI - Kedeputian)")
lines = lambda n: [l.strip() for l in Path(f"{S}/ms/t{n}.txt").read_text(encoding="utf-8").split("\n") if l.strip() and not SKIP.match(l.strip())]
out = {}
for n in (29, 30):
    L = lines(n)[1:]
    title = L.pop(0)
    items, foot = [], []
    for l in L:
        m = re.match(r"^(\d+)\. \[(.+?)\] (.*)$", l)
        if l.startswith("Seluruh berita diakses"):
            foot.append(l)
        elif m:
            items.append({"no": int(m.group(1)), "category": m.group(2), "rest": m.group(3)})
        elif foot:
            foot.append(l)
        else:
            items[-1]["rest"] += l  # wrapped URL or title: joined without a space (URLs wrap mid-token)
    for it in items:
        t, _, url = it.pop("rest").rpartition(" — ")
        it.update({"title": t, "url": url, "url_note": None})
    out[n] = {"title": title, "items": items, "footnote": " ".join(foot)}
L = lines(31)[1:]
title = L.pop(0)
i = L.index("FOTO TOKOH · WIKIMEDIA COMMONS") + 1
photos, buf = [], ""
while L[i] != "LOGO MEDIA":
    buf = (buf + " " + L[i]).strip() if buf else L[i]
    if re.search(r"https://\S+$", buf):
        name, _, rest = buf.partition(" — ")
        meta, _, url = rest.rpartition(" — ")
        parts = meta.split(" · ")
        photos.append({"name": name, "file": parts[0], "license": parts[1], "author": " · ".join(parts[2:]) or "", "url": url})
        buf = ""
    i += 1
j = L.index("DATA DAN IKON")
out[31] = {"title": title, "photos": photos, "logos": " ".join(L[i + 1:j]), "data": " ".join(L[j + 1:])}
Path(f"{S}/ms_p29_31.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(len(out[29]["items"]), len(out[30]["items"]), out[30]["items"][-1], len(photos), photos[-1])
