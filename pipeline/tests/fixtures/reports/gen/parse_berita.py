"""Parse Media Summary v2 'Berita kunci' pages (pdftotext -raw) into berita_kunci page dicts."""
import json
import re
import sys
from pathlib import Path

S = sys.argv[1]
SKIP = re.compile(r"^(Media Summary|DOKUMEN INTERNAL|Tidak untuk disebarluaskan|Senin, 26 Oktober 2026|BAKOM RI - Kedeputian)")
def is_heading(l):
    return l == l.upper() and re.search(r"[A-Z]", l) and not l.startswith(("•", "Tanggal:")) and len(l) < 70
pages = []
for n in range(5, 10):
    lines = [l.strip() for l in Path(f"{S}/ms/t{n}.txt").read_text(encoding="utf-8").split("\n") if l.strip() and not SKIP.match(l.strip())]
    eyebrow = lines.pop(0)
    title = []
    while lines and not is_heading(lines[0]):
        title.append(lines.pop(0))
    sections, art, foot = [], None, []
    for l in lines:
        if foot or l.startswith("Ringkasan disusun"):
            foot.append(l); continue
        if is_heading(l) and (art is None or art.get("done")):
            sections.append({"group": None, "heading": l, "articles": []}); art = None; continue
        if l.startswith("Tanggal:"):
            m = re.match(r"Tanggal: (\d\d)\.(\d\d)\.(\d{4}) \| Narasi: (\w+) \| Sumber: (.*?) \| Kategori: (.*)", l)
            d, mo, y, sent, src, cat = m.groups()
            art.update({"date": f"{y}-{mo}-{d}", "sentiment": sent, "source": src, "category": cat, "done": True}); continue
        if art is None or art.get("done"):
            art = {"title": l, "bullets": [], "author": None, "editor": None, "url": ""}
            sections[-1]["articles"].append(art); continue
        if l.startswith("•"):
            art["bullets"].append(l[1:].strip())
        elif art["bullets"]:
            art["bullets"][-1] += " " + l
        else:
            art["title"] += " " + l
    for s in sections:
        for a in s["articles"]:
            a.pop("done", None)
    footnote = " ".join(foot).split("BAKOM RI - Kedeputian")[0].strip()
    pages.append({"type": "berita_kunci", "ref_page": n,
                  "header": {"eyebrow": eyebrow, "title": " ".join(title), "icon": "document"},
                  "category_label": "Kategori", "sentiment_label": "Narasi", "intro": None, "sections": sections, "footnote": footnote})
Path(f"{S}/ms_p5_9.json").write_text(json.dumps(pages, ensure_ascii=False, indent=1))
for p in pages:
    print(p["ref_page"], p["header"]["eyebrow"], "|", p["header"]["title"][:60], "|", [(s["heading"], len(s["articles"])) for s in p["sections"]])
