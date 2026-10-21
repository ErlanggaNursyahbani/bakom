"""Manual face crops (center x, center y, side in px of the 330px-wide Commons thumb)."""
import sys, io
from PIL import Image
S, R = sys.argv[1], sys.argv[2]
CROPS = {"zulkifli-hasan": (140, 175, 180), "arifah-fauzi": (117, 362, 200), "diaz-hendropriyono": (139, 85, 150),
         "andrew-chen-kah-eng": (125, 75, 140), "suahasil-nazara": (165, 120, 190), "rudy-masud": (175, 90, 180)}
for slug, (cx, cy, side) in CROPS.items():
    im = Image.open(f"{S}/raw/officials/{slug}.bin").convert("RGB")
    x0 = max(0, min(im.width - side, cx - side // 2)); y0 = max(0, min(im.height - side, cy - side // 2))
    out = im.crop((x0, y0, x0 + side, y0 + side)).resize((160, 160), Image.LANCZOS)
    buf = io.BytesIO(); out.save(buf, "WEBP", quality=85, method=6)
    assert buf.tell() < 20480
    open(f"{R}/{slug}.webp", "wb").write(buf.getvalue()); print(slug, buf.tell())
