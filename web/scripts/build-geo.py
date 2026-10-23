"""Project + simplify Indonesia ADM1 (OCHA ROAP via geoBoundaries gbHumanitarian, CC BY 3.0 IGO)
and Natural Earth 50m neighbours (public domain) into pre-projected SVG paths. Stdlib only.
Usage: python3 -I build_geo.py <idn_adm1.geojson> <ne_countries.geojson> <out.ts> [tolerance_px]
"""
import json
import math
import sys

LON0, LON1, LAT0, LAT1 = 94.6, 141.4, -11.2, 6.4
W = 1000.0
K = W / (LON1 - LON0)
H = round((LAT1 - LAT0) * K, 1)
TOL = float(sys.argv[4]) if len(sys.argv) > 4 else 0.55
MIN_AREA = 1.2  # px^2: drop specks (the largest ring of each province is always kept)

NAMES = {
    "Dki Jakarta": "DKI Jakarta",
    "Daerah Istimewa Yogyakarta": "DI Yogyakarta",
}


def slug(name):
    return name.lower().replace(" ", "-")


def proj(lon, lat):
    return ((lon - LON0) * K, (LAT1 - lat) * K)


def dp(pts, tol):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / L if L else math.hypot(px - ax, py - ay)
            if d > best:
                best, idx = d, i
        if best > tol:
            keep[idx] = True
            stack.append((a, idx))
            stack.append((idx, b))
    return [p for p, k in zip(pts, keep) if k]


def area(r):
    s = 0.0
    for i in range(len(r)):
        x1, y1 = r[i]
        x2, y2 = r[(i + 1) % len(r)]
        s += x1 * y2 - x2 * y1
    return s / 2


def centroid(r):
    a = area(r)
    if abs(a) < 1e-9:
        xs = [p[0] for p in r]
        ys = [p[1] for p in r]
        return sum(xs) / len(xs), sum(ys) / len(ys)
    cx = cy = 0.0
    for i in range(len(r)):
        x1, y1 = r[i]
        x2, y2 = r[(i + 1) % len(r)]
        f = x1 * y2 - x2 * y1
        cx += (x1 + x2) * f
        cy += (y1 + y2) * f
    return cx / (6 * a), cy / (6 * a)


def rings_of(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    return [ring for poly in polys for ring in poly]


def path(rings):
    out = []
    for r in rings:
        pts = []
        lx = ly = None
        for x, y in r:
            rx, ry = round(x, 1), round(y, 1)
            if (rx, ry) == (lx, ly):
                continue
            pts.append(f"{rx:g},{ry:g}")
            lx, ly = rx, ry
        if len(pts) >= 3:
            out.append("M" + "L".join(pts) + "Z")
    return "".join(out)


def simplify(geom, keep_largest):
    rings = []
    for ring in rings_of(geom):
        pr = [proj(lon, lat) for lon, lat in ring]
        s = dp(pr, TOL)
        if len(s) >= 4:
            rings.append(s)
    if not rings:
        return []
    largest = max(rings, key=lambda r: abs(area(r)))
    return [r for r in rings if abs(area(r)) >= MIN_AREA or (keep_largest and r is largest)]


def main():
    idn = json.load(open(sys.argv[1]))
    ne = json.load(open(sys.argv[2]))
    provs = []
    for f in idn["features"]:
        raw = f["properties"]["shapeName"]
        name = NAMES.get(raw, raw)
        rings = simplify(f["geometry"], True)
        largest = max(rings, key=lambda r: abs(area(r)))
        cx, cy = centroid(largest)
        provs.append({"key": slug(name), "name": name, "cx": round(cx, 1), "cy": round(cy, 1), "d": path(rings)})
    provs.sort(key=lambda p: p["name"])

    nb_rings = []
    for f in ne["features"]:
        if f["properties"].get("ADM0_A3") not in {"MYS", "BRN", "TLS", "PNG", "SGP", "PHL"}:
            continue
        for r in simplify(f["geometry"], False):
            xs = [p[0] for p in r]
            ys = [p[1] for p in r]
            if max(xs) < -20 or min(xs) > W + 20 or max(ys) < -20 or min(ys) > H + 20:
                continue
            nb_rings.append(r)

    with open(sys.argv[3], "w") as o:
        o.write(HEADER.format(w=int(W), h=H, lon0=LON0, lon1=LON1, lat0=LAT0, lat1=LAT1, tol=TOL, k=round(K, 4)))
        o.write(f"export const GEO_VIEWBOX = {{ width: {int(W)}, height: {H} }} as const;\n\n")
        o.write("/** Neighbouring land (Malaysia, Brunei, Singapore, the Philippines, Timor-Leste, Papua New Guinea), for context only. */\n")
        o.write(f"export const NEIGHBOUR_PATH =\n  {json.dumps(path(nb_rings))};\n\n")
        o.write("/** 34 provinces: key (slug of the name), name, label anchor (centroid of the largest island) and SVG path. */\n")
        o.write("export const PROVINCE_SHAPES: readonly ProvinceShape[] = [\n")
        for p in provs:
            o.write(f"  {{ key: {json.dumps(p['key'])}, name: {json.dumps(p['name'])}, cx: {p['cx']}, cy: {p['cy']}, d: {json.dumps(p['d'])} }},\n")
        o.write("];\n")


HEADER = """/**
 * Indonesia province outlines, pre-projected to SVG paths. GENERATED: do not edit by hand.
 *
 * Sources and licences:
 * - Provinces (34, ADM1, 2019): OCHA Regional Office for Asia and the Pacific (ROAP), published on HDX and
 *   redistributed by geoBoundaries (gbHumanitarian IDN ADM1, build 9469f09,
 *   https://www.geoboundaries.org). Licence: Creative Commons Attribution 3.0 IGO (CC BY 3.0 IGO).
 *   Attribution: "Batas provinsi: OCHA ROAP / geoBoundaries (CC BY 3.0 IGO)".
 * - Neighbouring countries: Natural Earth 1:50m admin-0 countries v5.1.2 (public domain).
 *
 * Processing: equirectangular projection lon {lon0}–{lon1} E, lat {lat0}–{lat1} ({k} px per degree),
 * viewBox {w} x {h}; Douglas-Peucker at {tol} px; rings under 1.2 px^2 dropped (each province keeps its largest);
 * coordinates rounded to 0.1 px. The 2022 Papua split (Papua Selatan, Papua Tengah, Papua Pegunungan,
 * Papua Barat Daya) is not in the source: those provinces are drawn as part of Papua / Papua Barat.
 */

export interface ProvinceShape {{
  key: string;
  name: string;
  cx: number;
  cy: number;
  d: string;
}}

"""

if __name__ == "__main__":
    main()
