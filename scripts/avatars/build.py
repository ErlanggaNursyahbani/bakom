"""Fetch Commons metadata + thumbnails for curated selection, convert to 160px WebP."""
import sys, json, re, html, io, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wd import *
from PIL import Image, ImageOps

SCRATCH, REPO = sys.argv[1], sys.argv[2]
SEL = json.load(open(f"{SCRATCH}/work/selection.json"))
OUT_O = f"{REPO}/web/public/avatars/officials"; OUT_I = f"{REPO}/web/public/avatars/institutions"
os.makedirs(OUT_O, exist_ok=True); os.makedirs(OUT_I, exist_ok=True)
RAW = f"{SCRATCH}/raw"; os.makedirs(RAW, exist_ok=True)
SIZE, MAX_BYTES = 160, 20 * 1024
FREE = re.compile(r"^(cc0|public domain|pd\b|pd-|cc[- ]by(-sa)?([ -]\d(\.\d)?)?)", re.I)

def strip(s):
    s = re.sub(r"<[^>]+>", "", s or ""); s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()

def imageinfo(titles, width):
    out = {}
    for i in range(0, len(titles), 40):
        chunk = titles[i:i+40]
        d = get(CM, {"action":"query","titles":"|".join("File:"+t for t in chunk),"prop":"imageinfo",
                     "iiprop":"url|extmetadata|mime|size","iiurlwidth":width,"format":"json"})
        norm = {n["to"]: n["from"] for n in d["query"].get("normalized", [])}
        for p in d["query"]["pages"].values():
            src = norm.get(p["title"], p["title"]).removeprefix("File:")
            out[src] = p.get("imageinfo", [None])[0]
    return out

def meta(ii):
    em = ii.get("extmetadata", {})
    lic = strip(em.get("LicenseShortName", {}).get("value", ""))
    artist = strip(em.get("Artist", {}).get("value", "")) or strip(em.get("Credit", {}).get("value", "")) or "unknown"
    return lic, artist[:200]

def save_webp(img, path):
    for q in (85, 78, 70, 60, 50, 40):
        buf = io.BytesIO(); img.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() < MAX_BYTES:
            open(path, "wb").write(buf.getvalue()); return buf.tell()
    raise RuntimeError("too big")

def face(im):
    im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size; side = min(w, h)
    x = (w - side) // 2
    y = int((h - side) * 0.15) if h > w else 0   # bias toward top: faces sit in upper third
    return im.crop((x, y, x + side, y + side)).resize((SIZE, SIZE), Image.LANCZOS)

def logo(im):
    im = im.convert("RGBA")
    bbox = im.getbbox()
    if bbox: im = im.crop(bbox)
    inner = SIZE - 2 * 14
    im.thumbnail((inner, inner), Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 255))
    canvas.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return canvas.convert("RGB")

def process(kind, key, fname, ii, outdir, outname, transform, report):
    if not ii or "thumburl" not in ii:
        report["skipped"].append((kind, key, "no imageinfo/thumb")); return None
    lic, artist = meta(ii)
    if not FREE.match(lic):
        report["skipped"].append((kind, key, f"license not free: {lic!r} ({fname})")); return None
    raw = get(ii["thumburl"], raw=True)
    rdir = f"{RAW}/{kind}"; os.makedirs(rdir, exist_ok=True)
    open(f"{rdir}/{outname}.bin", "wb").write(raw)
    img = transform(Image.open(io.BytesIO(raw)))
    n = save_webp(img, f"{outdir}/{outname}.webp")
    return {"file": f"/avatars/{kind}/{outname}.webp", "source_url": ii["descriptionurl"], "license": lic, "artist": artist, "_bytes": n, "_commons_file": fname}

report = {"skipped": []}
# officials: resolve P18 from the curated QIDs
ents = entities(SEL["officials"].values(), props="claims")
o_files = {}
for slug, q in SEL["officials"].items():
    p18 = claim_vals(ents.get(q, {}), "P18")
    if p18: o_files[slug] = p18[0]
    else: report["skipped"].append(("officials", slug, "no P18"))
oi = imageinfo(list(o_files.values()), 256)
officials = []
for slug, f in o_files.items():
    r = process("officials", slug, f, oi.get(f), OUT_O, slug, face, report)
    if r: officials.append({"slug": slug, "wikidata": SEL["officials"][slug], **r})
ii = imageinfo(list(SEL["institutions"].values()), 320)
institutions = []
for abbr, f in SEL["institutions"].items():
    name = re.sub(r"[^a-z0-9]+", "-", abbr.lower()).strip("-")
    r = process("institutions", abbr, f, ii.get(f), OUT_I, name, logo, report)
    if r: institutions.append({"abbr": abbr, **r})
json.dump({"officials": officials, "institutions": institutions, "skipped": report["skipped"]},
          open(f"{SCRATCH}/work/build_result.json", "w"), ensure_ascii=False, indent=1)
print(len(officials), "officials;", len(institutions), "institutions")
for s in report["skipped"]: print("SKIP", s)
