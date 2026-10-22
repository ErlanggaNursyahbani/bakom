"""Fetch Commons metadata + thumbnails for the curated selection and convert them to WebP.

  python build.py [cache_dir]            160px avatars + logos (writes <cache_dir>/build_result.json to merge by hand)
  python build.py portraits [cache_dir]  480x600 portraits for every official already in data/seed/avatars.json
"""
import sys, json, re, html, io, os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from wd import *
from PIL import Image, ImageOps

REPO = os.path.dirname(os.path.dirname(HERE))
MODE = "portraits" if sys.argv[1:2] == ["portraits"] else "small"
CACHE = (sys.argv[2:] if MODE == "portraits" else sys.argv[1:]) or [os.path.join(tempfile.gettempdir(), "bakom-avatars")]
CACHE = CACHE[0]
SEED = f"{REPO}/data/seed/avatars.json"
OUT_O = f"{REPO}/web/public/avatars/officials"; OUT_I = f"{REPO}/web/public/avatars/institutions"
OUT_P = f"{REPO}/web/public/avatars/officials-lg"
RAW = f"{CACHE}/raw"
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

def save_webp(img, path, max_bytes=MAX_BYTES):
    for q in (85, 78, 70, 60, 50, 40):
        buf = io.BytesIO(); img.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() < max_bytes:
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

# Portraits: 4:5, 480x600, < 60 KB. Head-and-shoulders crop biased to the top (faces sit in the upper third).
PW, PH, P_MAX = 480, 600, 60 * 1024
# Same hand-set faces as recrop.py (center x, center y, face side in px of the 330px-wide thumb).
from recrop import CROPS
# Full-body sources where the generic crop leaves the face too small: (centre x, top) as fractions of the
# source width/height, crop width as a fraction of the source width.
PORTRAIT_CROPS = {"abdul-muti": (0.52, 0.0, 0.6), "arrmanatha-nasir": (0.54, 0.03, 0.6),
                  "suyudi-ario-seto": (0.45, 0.02, 0.6), "diaz-hendropriyono": (0.37, 0.0, 0.55)}

def portrait(im, slug):
    im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size
    if slug in PORTRAIT_CROPS:
        fx, fy, fw = PORTRAIT_CROPS[slug]
        cw = w * fw; ch = cw * PH / PW; x = w * fx - cw / 2; y = h * fy
    elif slug in CROPS:
        k = w / 330; cx, cy, side = (v * k for v in CROPS[slug])
        cw = min(w, side * 1.5, h * PW / PH); ch = cw * PH / PW
        x = cx - cw / 2; y = cy - ch * 0.4
    elif h * PW >= w * PH:   # taller than 4:5: full width, keep the top
        cw, ch = w, w * PH / PW; x, y = 0, (h - ch) * 0.15
    else:                    # wider: full height, centred
        ch, cw = h, h * PW / PH; x, y = (w - cw) / 2, 0
    x = max(0, min(w - cw, x)); y = max(0, min(h - ch, y))
    return im.crop((round(x), round(y), round(x + cw), round(y + ch))).resize((PW, PH), Image.LANCZOS)

def build_portraits():
    seed = json.load(open(SEED))
    os.makedirs(OUT_P, exist_ok=True); os.makedirs(f"{RAW}/officials-lg", exist_ok=True)
    files = {o["slug"]: urllib.parse.unquote(o["source_url"].rsplit("/File:", 1)[1]).replace("_", " ") for o in seed["officials"]}
    ii = imageinfo(list(files.values()), 960)
    for o in seed["officials"]:
        info = ii.get(files[o["slug"]])
        if not info or "thumburl" not in info:
            print("SKIP", o["slug"], "no imageinfo"); continue
        cached = f"{RAW}/officials-lg/{o['slug']}.bin"
        if not os.path.exists(cached): open(cached, "wb").write(get(info["thumburl"], raw=True))
        n = save_webp(portrait(Image.open(cached), o["slug"]), f"{OUT_P}/{o['slug']}.webp", P_MAX)
        o["portrait"] = f"/avatars/officials-lg/{o['slug']}.webp"
        print(o["slug"], info.get("thumbwidth"), n)
    json.dump(seed, open(SEED, "w"), ensure_ascii=False, indent=2); open(SEED, "a").write("\n")

def build_small():
    SEL = json.load(open(f"{HERE}/selection.json"))
    os.makedirs(OUT_O, exist_ok=True); os.makedirs(OUT_I, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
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
              open(f"{CACHE}/build_result.json", "w"), ensure_ascii=False, indent=1)
    print(len(officials), "officials;", len(institutions), "institutions")
    for s in report["skipped"]: print("SKIP", s)

if __name__ == "__main__":
    build_portraits() if MODE == "portraits" else build_small()
