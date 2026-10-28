"""SVG charts for the PDF reports (Daily Brief, Media Summary, Media Summary MBG/BGN).

Pure functions: plain dicts in, an `<svg>` string out. No JS, no randomness, so the same data renders
the same bytes. Colours were sampled from the 20 Okt 2026 reference PDFs; text uses the Nunito family
that base.html.j2 embeds. Sizes are CSS px on an A4 page (794 px wide); the SVG carries a viewBox, so a
template may scale it with `width:100%`. Empty input renders a "Belum ada data" box, never an error.

Sentiment rows use the keys pos / neu / neg (counts or percentages, normalised per row where a
chart is 100%). A tone is "pos" | "neu" | "neg" (| "navy" for neutral emphasis on end labels).
"""
import hashlib
import math
from xml.sax.saxutils import escape

NAVY, POS, NEG, NEU = "#112A4F", "#1E7A6D", "#C7231A", "#C3CAD4"
GOLD, RED, BRICK, TEAL = "#B8912F", "#EF2B20", "#A9432F", "#2E8B84"
NEU_MARK, TIER_LOW = "#8B93A6", "#99A5B3"   # neutral node/border; Viral Meter "Rendah"
INK, MUTED, GRID, AXIS, RIM_GOLD = "#24292D", "#6B7079", "#E6E7EB", "#D1D6DA", "#E4BF75"
SENT = {"pos": POS, "neu": NEU, "neg": NEG}
TONE_TEXT = {"pos": POS, "neg": NEG, "neu": "#8A93A0", "navy": NAVY}
TONE_MARK = {"pos": POS, "neg": NEG, "neu": NEU_MARK}
SENT_NAME = {"pos": "Positif", "neu": "Netral", "neg": "Negatif"}
TIER_COLOR = {"tinggi": RED, "sedang": GOLD, "rendah": TIER_LOW}
TIER_TEXT = {"tinggi": RED, "sedang": GOLD, "rendah": "#8A93A0"}
# Issue palette of the Daily Brief donuts, in legend order (last = "Isu lain").
CATEGORY = ("#112A4F", "#2E8B84", "#B8912F", "#EF2B20", "#6E8BB0",
            "#8FC9C3", "#D9C08A", "#8A94A6", "#3E5C86", "#B9C4D2")


# ---------- formatting (id-ID) ----------

def num(v, d=1):
    return f"{v:.{d}f}".replace(".", ",")


def pct(v, d=1):
    return num(v, d) + "%"


def signed(v):
    """+14 / −3 / 0 for whole numbers; a float keeps one decimal (+7,8 / +9,0: MAS and PRS in Media v2)."""
    if isinstance(v, float):
        return snum(v)
    v = round(v)
    return f"+{v}" if v > 0 else (f"−{-v}" if v < 0 else "0")


def tone(score):
    """Colour of a Score Narasi Positif, as in the reference (+20 and -10 stay grey); None (no data yet) is grey."""
    if score is None:
        return "neu"
    return "pos" if score > 20 else ("neg" if score < -10 else "neu")


def tier_of(value):
    return "tinggi" if value > 72 else ("sedang" if value >= 55 else "rendah")


# ---------- svg primitives ----------

def _f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def _attr(s):
    return escape(str(s), {'"': "&quot;"})


def _svg(w, h, body, label=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {_f(w)} {_f(h)}" width="{_f(w)}" '
            f'height="{_f(h)}" font-family="Nunito, sans-serif" role="img" aria-label="{_attr(label)}">'
            f'{"".join(body)}</svg>')


def _t(x, y, s, size=8, fill=INK, anchor="start", weight=400, italic=False, halo=False, lh=1.2):
    """Text centred vertically on y; "\\n" splits lines around that centre."""
    lines = str(s).split("\n")
    y0 = y - (len(lines) - 1) * size * lh / 2
    style = ' font-style="italic"' if italic else ""
    if halo:  # True = white; a colour string = that colour
        style += f' stroke="{halo if isinstance(halo, str) else "#fff"}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"'
    spans = "".join(f'<tspan x="{_f(x)}" y="{_f(y0 + i * size * lh)}">{escape(ln)}</tspan>'
                    for i, ln in enumerate(lines))
    return (f'<text font-size="{_f(size)}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" '
            f'dominant-baseline="central"{style}>{spans}</text>')


def _r(x, y, w, h, fill, rx=0, extra=""):
    return f'<rect x="{_f(x)}" y="{_f(y)}" width="{_f(max(w, 0))}" height="{_f(h)}" rx="{rx}" fill="{fill}"{extra}/>'


def _l(x1, y1, x2, y2, stroke, w=1, extra=""):
    return (f'<line x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(x2)}" y2="{_f(y2)}" stroke="{stroke}" '
            f'stroke-width="{_f(w)}"{extra}/>')


def tw(s, size, bold=False):
    """Approximate rendered width of Nunito text (widest line)."""
    def one(line):
        w = 0.0
        for c in line:
            if c in "il.,:;|!'1 ()":
                w += 0.3
            elif c in "MWmw":
                w += 0.85
            elif c.isupper() or c in "%&":
                w += 0.66
            elif c.isdigit():
                w += 0.56
            else:
                w += 0.52
        return w * size * (1.06 if bold else 1)
    return max(one(ln) for ln in str(s).split("\n"))


def _lum(hex_color):
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _on(fill):
    return "#3A4556" if _lum(fill) > 0.6 else "#fff"


def _empty(w, h, label=""):
    return _svg(w, h, [_r(0.5, 0.5, w - 1, h - 1, "#F6F7F9", 6, f' stroke="{GRID}"'),
                       _t(w / 2, h / 2, "Belum ada data", 9, MUTED, "middle", italic=True)], label)


def _ticks(hi, n=5):
    if hi <= 0:
        return [0, 1]
    raw = hi / n
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw - 1e-9)
    return [i * step for i in range(math.ceil(hi / step - 1e-9) + 1)]


def _tick(v):
    return str(int(v)) if float(v).is_integer() else num(v)


def _legend(x, y, items, size=7.5, gap=14, vertical=False):
    """items = [(label, colour)]; square swatches."""
    out = []
    for label, color in items:
        out += [_r(x, y - 3.5, 7, 7, color), _t(x + 11, y, label, size, INK)]
        if vertical:
            y += gap
        else:
            x += 11 + tw(label, size) + gap
    return out


def _legend_w(items, size=7.5, gap=14):
    return sum(11 + tw(lb, size) + gap for lb, _ in items) - gap


def _total(row, keys=("pos", "neu", "neg")):
    return sum(row.get(k) or 0 for k in keys)


# ---------- donut ----------

def donut(segments, center_label="", center_sub="", size=150, ring=0.3, center_color=NAVY, center_size=None):
    """segments = [{value, color, label_color?}], drawn clockwise from 12 o'clock with "%" on the ring."""
    c, R = size / 2, size / 2 - 2
    r, mid = R * (1 - ring), R * (1 - ring / 2)
    total = sum(s["value"] for s in segments)
    body = []
    if total <= 0:  # grey ring keeps the page layout; the centre says why it is empty
        center_sub = "Belum ada data"
        body.append(f'<circle cx="{_f(c)}" cy="{_f(c)}" r="{_f(mid)}" fill="none" stroke="{GRID}" stroke-width="{_f(R - r)}"/>')
    a0 = -math.pi / 2
    for s in segments if total > 0 else []:
        share = s["value"] / total
        a1 = a0 + share * 2 * math.pi
        if share >= 0.9999:
            body.append(f'<circle cx="{_f(c)}" cy="{_f(c)}" r="{_f(mid)}" fill="none" stroke="{s["color"]}" stroke-width="{_f(R - r)}"/>')
        elif share > 0:
            big = 1 if share > 0.5 else 0
            p = lambda rad, a: f"{_f(c + rad * math.cos(a))} {_f(c + rad * math.sin(a))}"
            body.append(f'<path d="M{p(R, a0)} A{_f(R)} {_f(R)} 0 {big} 1 {p(R, a1)} L{p(r, a1)} '
                        f'A{_f(r)} {_f(r)} 0 {big} 0 {p(r, a0)} Z" fill="{s["color"]}" stroke="#fff" stroke-width="1.5"/>')
        if share >= 0.03:
            am = (a0 + a1) / 2
            body.append(_t(c + mid * math.cos(am), c + mid * math.sin(am), f"{round(share * 100)}%",
                           max(5.5, size * 0.045), s.get("label_color", "#fff"), "middle", 800))
        a0 = a1
    cs = center_size or size * 0.09
    if center_label:
        body.append(_t(c, c - (cs * 0.35 if center_sub else 0), center_label, cs, center_color, "middle", 800))
    if center_sub:
        body.append(_t(c, c + cs * 0.55, center_sub, max(6, size * 0.045), MUTED, "middle"))
    return _svg(size, size, body, center_label)


# ---------- horizontal bars ----------

def hbar_stacked_sentiment(rows, columns=(), mode="share", width=560, legend=None, pitch=24):
    """mode "share": 100% bars neg|neu|pos with "%" inside, plus right columns (Media p3, MBG p4).
    rows = [{label, pos, neu, neg, cols: [str | {text, tone}]}], columns = header strings ("\\n" ok).
    mode "count": Daily p3 porsi & sentimen; rows also carry `end` ("19,3%"), see hbar_count_sentiment."""
    if mode == "count":
        return hbar_count_sentiment(rows, order=("pos", "neu", "neg"), width=width, axis=False, label_size=7)
    if not rows:
        return _empty(width, 120, "Sentimen per klaster")
    size, bh, col_w = 8.5, round(pitch * 0.62), 50  # pitch: row height (19 isu on Media v2 p3 need 17)
    label_w = min(width * 0.38, max(tw(r["label"], size) for r in rows) + 12)
    head_h = 8 + 10 * max((h.count("\n") + 1 for h in columns), default=0)
    x0, x1 = label_w, width - len(columns) * col_w - 6
    body = [_t(x1 + 10 + i * col_w, head_h / 2, h, 6.5, MUTED, lh=1.35) for i, h in enumerate(columns)]
    y = head_h + 4
    for row in rows:
        cy = y + pitch / 2
        body.append(_t(x0 - 8, cy, row["label"], size, INK, "end"))
        total, x = _total(row), x0
        for k in ("neg", "neu", "pos"):
            w = (row.get(k) or 0) / total * (x1 - x0) if total else 0
            body.append(_r(x, cy - bh / 2, w, bh, SENT[k]))
            if w >= 20:
                body.append(_t(x + w / 2, cy, f"{round((row.get(k) or 0) / total * 100)}%", 7, _on(SENT[k]), "middle", 700))
            x += w
        for i, cell in enumerate(row.get("cols", ())):
            cell = cell if isinstance(cell, dict) else {"text": cell}
            colored = cell.get("tone") in ("pos", "neg")
            body.append(_t(x1 + 10 + i * col_w, cy, cell["text"], 8, TONE_TEXT[cell["tone"]] if colored else MUTED,
                           weight=800 if colored else 400))
        y += pitch
    names = legend or ("Negatif/kontra", "Netral", "Positif/pro")  # legend = (neg, neu, pos) labels
    items = list(zip(names, (NEG, NEU, POS)))
    body += _legend((x0 + x1) / 2 - _legend_w(items) / 2, y + 18, items)
    return _svg(width, y + 30, body, "Sentimen per klaster")


def hbar_count_sentiment(rows, order=("neg", "neu", "pos"), width=360, axis=True, axis_title="",
                         legend=True, label_size=8, bar_h=11, pitch=19):
    """Stacked count bars with a label at the end (Daily p3, Media p14 & p16 pangsa suara, MBG p19/p20).
    rows = [{label, pos, neu, neg, end?: str, end_tone?: pos|neu|neg|navy (default navy)}].
    Segments follow `order` from the left; the legend sits in the lower right corner."""
    if not rows:
        return _empty(width, 120, "Jumlah berita per sentimen")
    label_w = min(width * 0.4, max(tw(r["label"], label_size) for r in rows) + 10)
    end_size = label_size - 0.5
    end_w = max((tw(r.get("end", ""), end_size, True) for r in rows), default=0) + 8
    ticks = _ticks(max(_total(r) for r in rows))
    x0, x1, top = label_w, width - end_w, 4
    sx = lambda v: x0 + v / ticks[-1] * (x1 - x0)
    plot_b = top + len(rows) * pitch
    body = []
    if axis:
        for t in ticks:
            body += [_l(sx(t), top, sx(t), plot_b, GRID, 0.8), _t(sx(t), plot_b + 9, _tick(t), 7, MUTED, "middle")]
        if axis_title:
            body.append(_t((x0 + x1) / 2, plot_b + 22, axis_title, 7, MUTED, "middle"))
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        body.append(_t(x0 - 6, cy, row["label"], label_size, INK, "end"))
        x = x0
        for k in order:
            w = sx(row.get(k) or 0) - x0
            body.append(_r(x, cy - bar_h / 2, w, bar_h, SENT[k]))
            x += w
        if row.get("end"):
            body.append(_t(x + 4, cy, row["end"], end_size, TONE_TEXT[row.get("end_tone", "navy")], weight=800))
    h = plot_b + (30 if axis_title else 18 if axis else 6)
    if legend:
        items = [(SENT_NAME[k], SENT[k]) for k in order]
        lx = x1 - max(tw(lb, 7) for lb, _ in items) - 14
        body += _legend(lx, plot_b - 2 - 13 * (len(items) - 1), items, 7, 13, vertical=True)
    return _svg(width, h, body, "Jumlah berita per sentimen")


def diverging_bar(rows, width=300, empty_text="percakapan sangat sedikit"):
    """Kontra (left, red) vs pro (right, teal) in % (Daily p7). rows = [{label, pro, kontra}];
    pro None renders the placeholder text on the axis."""
    if not rows:
        return _empty(width, 120, "Pro vs kontra")
    size, pitch, bh, top = 8, 22, 13, 16
    label_w = min(width * 0.42, max(tw(r["label"], size) for r in rows) + 12)
    cx = label_w + (width - label_w) / 2
    half = (width - label_w) / 2 - 26
    body = [_t(cx - 14, 6, "Kontra", 7.5, NEG, "end", 800), _t(cx + 14, 6, "Pro", 7.5, POS, weight=800)]
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        body.append(_t(label_w - 10, cy, row["label"], size, INK, "end"))
        if row.get("pro") is None:
            body.append(_t(cx, cy, empty_text, 6.5, "#8A8F98", "middle", italic=True))
            continue
        k, p = row.get("kontra") or 0, row["pro"]
        body += [_r(cx - k / 100 * half, cy - bh / 2, k / 100 * half, bh, NEG), _r(cx, cy - bh / 2, p / 100 * half, bh, POS),
                 _t(cx - k / 100 * half - 3, cy, f"{round(k)}%", 7.5, NEG, "end", 800),
                 _t(cx + p / 100 * half + 3, cy, f"{round(p)}%", 7.5, POS, weight=800)]
    bottom = top + len(rows) * pitch
    body.append(_l(cx, top + 2, cx, bottom - 2, "#464A53", 1.2))
    return _svg(width, bottom + 4, body, "Pro vs kontra")


def hbar_tiers(rows, width=300):
    """Viral Meter per issue (Daily p5): rows = [{label, value 0-100}], bars coloured by tier,
    dotted lines at the tier thresholds, legend below."""
    if not rows:
        return _empty(width, 120, "Viral Meter")
    size, pitch, bh, top = 6.5, 15.5, 9, 4
    x0 = min(width * 0.4, max(tw(r["label"], size) for r in rows) + 8)
    x1 = width - 26  # values sit in a right-hand column, as in the reference
    sx = lambda v: x0 + max(0, min(v, 100)) / 100 * (x1 - 8 - x0)
    body = []
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        body += [_t(x0 - 4, cy, row["label"], size, INK, "end"),
                 _r(x0, cy - bh / 2, sx(row["value"]) - x0, bh, TIER_COLOR[tier_of(row["value"])]),
                 _t(x1 + 4, cy, num(row["value"]), 6.5, NAVY, weight=800)]
    bottom = top + len(rows) * pitch
    for t in (55, 72):  # the tier_of() thresholds
        body.append(_l(sx(t), top, sx(t), bottom, "#C08472", 0.8, ' stroke-dasharray="1.5 2"'))
    items = [("Tinggi (>72)", RED), ("Sedang (55–72)", GOLD), ("Rendah (<55)", TIER_LOW)]
    body += _legend(x0, bottom + 14, items, 6, 10)
    return _svg(width, bottom + 22, body, "Viral Meter per isu")


def frame_bars(rows, color=POS, width=260, title=""):
    """Kata pembingkai judul (Media p16): rows = [{label, value %, counter %}]; the thin grey bar is the
    share of the opposite side's headlines."""
    if not rows:
        return _empty(width, 120, title or "Kata pembingkai")
    size, pitch, bh = 8, 13.5, 9
    top = 18 if title else 4
    x0 = max(tw(r["label"], size) for r in rows) + 8
    ticks = _ticks(max(max(r["value"], r.get("counter") or 0) for r in rows), 4)
    x1 = width - 30
    sx = lambda v: x0 + v / ticks[-1] * (x1 - x0)
    bottom = top + len(rows) * pitch
    body = [_t(x0, 6, title, 8.5, color, weight=800)] if title else []
    for t in ticks:
        body += [_l(sx(t), top, sx(t), bottom, GRID, 0.8), _t(sx(t), bottom + 9, _tick(t), 7, MUTED, "middle")]
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        body += [_t(x0 - 5, cy, row["label"], size, INK, "end"), _r(x0, cy - bh / 2, sx(row["value"]) - x0, bh, color)]
        if row.get("counter"):
            body.append(_r(x0, cy - 1.5, sx(row["counter"]) - x0, 3, "#9AA3AE"))
        body.append(_t(sx(row["value"]) + 3, cy, pct(row["value"]), 7.5, color, weight=800))
    return _svg(width, bottom + 16, body, title or "Kata pembingkai")


# ---------- gauge ----------

def gauge(value, tier=None, size=80, caption="", show_value=True, digits=1):
    """Viral Meter speedometer (Daily p4-p6, p8, p19): grey 0-55, gold 55-72, red 72-100, navy needle,
    value below in the tier colour. `size` is the width in px."""
    t = (tier or tier_of(value)).lower()
    R = size * 0.42
    sw = R * 0.27
    rm, cx, cy = R - sw / 2, size / 2, R + 2
    ang = lambda v: math.pi * (1 - max(0, min(v, 100)) / 100)
    pt = lambda v, rad: (cx + rad * math.cos(ang(v)), cy - rad * math.sin(ang(v)))
    body = []
    for a, b, color in ((0, 55, NEU), (55, 72, GOLD), (72, 100, RED)):
        (xa, ya), (xb, yb) = pt(a, rm), pt(b, rm)
        body.append(f'<path d="M{_f(xa)} {_f(ya)} A{_f(rm)} {_f(rm)} 0 0 1 {_f(xb)} {_f(yb)}" fill="none" '
                    f'stroke="{color}" stroke-width="{_f(sw)}"/>')
    nx, ny = pt(value, R - sw * 0.9)
    body += [_l(cx, cy, nx, ny, NAVY, max(1.5, size * 0.035), ' stroke-linecap="round"'),
             f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{_f(size * 0.05)}" fill="{NAVY}"/>']
    if show_value:
        body.append(_t(cx, cy + size * 0.2, num(value, digits), size * 0.2, TIER_TEXT.get(t, NAVY), "middle", 800))
    h = cy + (size * 0.32 if show_value else size * 0.08)
    if caption:
        body.append(_t(cx, h + size * 0.04, caption, size * 0.1, MUTED, "middle", 700))
        h += size * 0.13
    return _svg(size, h, body, f"Viral Meter {num(value)}")


# ---------- lines and vertical bars ----------

def line_multi(series, x_ticks, width=330, height=230, baseline=100, y_title=""):
    """Hourly index lines (Daily p5). series = [{name, color, values: [float | None]}],
    x_ticks = [(index, "18/10\\n12.00")]. Dotted line at `baseline`, legend on top."""
    vals = [v for s in series for v in s["values"] if v is not None]
    if not vals:
        return _empty(width, height, "Laju unggahan")
    n = max(len(s["values"]) for s in series)
    x0, x1, y0, y1 = 44, width - 8, 34, height - 30
    ticks = _ticks(max(vals + [baseline or 0]))
    sx = lambda i: x0 + 6 + i / max(n - 1, 1) * (x1 - x0 - 12)
    sy = lambda v: y1 - v / ticks[-1] * (y1 - y0)
    items = [(s["name"], s["color"]) for s in series]
    lx = (width - sum(20 + tw(nm, 7.5) + 12 for nm, _ in items)) / 2
    body = []
    for nm, color in items:
        body += [_l(lx, 10, lx + 13, 10, color, 2.2), _t(lx + 17, 10, nm, 7.5, INK)]
        lx += 20 + tw(nm, 7.5) + 12
    for t in ticks:
        body += [_l(x0, sy(t), x1, sy(t), GRID, 0.8), _t(x0 - 6, sy(t), _tick(t), 7.5, MUTED, "end")]
    body.append(_l(x0, y1 + 4, x1, y1 + 4, AXIS, 1))
    if baseline is not None:
        body.append(_l(x0, sy(baseline), x1, sy(baseline), "#555B63", 0.8, ' stroke-dasharray="1 1.6"'))
    for i, label in x_ticks:
        body.append(_t(sx(i), y1 + 18, label, 7.5, MUTED, "middle"))
    if y_title:
        body.append(f'<g transform="translate(9 {_f((y0 + y1) / 2)}) rotate(-90)">{_t(0, 0, y_title, 6.5, MUTED, "middle")}</g>')
    for s in series:
        d, pen = "", "M"
        for i, v in enumerate(s["values"]):
            if v is None:
                pen = "M"
                continue
            d += f"{pen}{_f(sx(i))} {_f(sy(v))} "
            pen = "L"
        body.append(f'<path d="{d.strip()}" fill="none" stroke="{s["color"]}" stroke-width="2" stroke-linejoin="round"/>')
    return _svg(width, height, body, "Laju unggahan per jam")


def _stack_bar(x, w, row, sy, base):
    out, y = [], base
    for k in ("pos", "neu", "neg"):
        h = base - sy(row.get(k) or 0)
        out.append(_r(x, y - h, w, h, SENT[k]))
        y -= h
    return out, y


def bars_with_line(days, width=560, height=270, line_title="Score Narasi Positif harian", legend=None):
    """Daily stacked pos/neu/neg bars with the daily score as a gold line above (Media p9, MBG p11).
    days = [{label, pos, neu, neg, score: int | None}]."""
    if not days:
        return _empty(width, height, "Linimasa 7 hari")
    x0, x1, sep = 40, width - 8, 74
    y0, y1 = sep + 12, height - 22
    ticks = _ticks(max(_total(d) for d in days), 7)
    sy = lambda v: y1 - v / ticks[-1] * (y1 - y0)
    band = (x1 - x0) / len(days)
    cx = lambda i: x0 + band * (i + 0.5)
    body = [_t(x0 - 30, 8, line_title, 7.5, GOLD, weight=800)]
    for t in ticks:
        body += [_l(x0, sy(t), x1, sy(t), GRID, 0.8), _t(x0 - 8, sy(t), _tick(t), 7.5, MUTED, "end")]
    body.append(_l(x0, sep, x1, sep, AXIS, 1))
    for i, d in enumerate(days):
        bars, _ = _stack_bar(cx(i) - band * 0.31, band * 0.62, d, sy, y1)
        body += bars + [_t(cx(i), y1 + 11, d["label"], 7.5, MUTED, "middle")]
    body.append(_l(x0, y1, x1, y1, AXIS, 1))
    names = legend or {"pos": "Positif", "neu": "Netral", "neg": "Negatif"}
    body += _legend(x0 + 8, y0 + 4, [(names["pos"], POS), (names["neu"], NEU), (names["neg"], NEG)], 7, 13, vertical=True)
    pts = [(cx(i), d["score"]) for i, d in enumerate(days) if d.get("score") is not None]
    if pts:
        lo, hi = min(p[1] for p in pts), max(p[1] for p in pts)
        ly = lambda v: 60 - (v - lo) / ((hi - lo) or 1) * 34
        body.append(f'<polyline points="{" ".join(f"{_f(x)},{_f(ly(v))}" for x, v in pts)}" fill="none" '
                    f'stroke="{GOLD}" stroke-width="2" stroke-linejoin="round"/>')
        for x, v in pts:
            body += [f'<circle cx="{_f(x)}" cy="{_f(ly(v))}" r="3.2" fill="{GOLD}"/>',
                     _t(x, ly(v) - 9, signed(v), 7.5, GOLD, "middle", 800)]
    return _svg(width, height, body, "Linimasa 7 hari")


def small_multiple(panel, width=210, height=170):
    """One panel of 'Linimasa per klaster' (Media p10, MBG p12). panel = {title, score, days: [{label,
    pos, neu, neg}], annotations: [{day, text, dx?, dy?}], ymax?}. Annotations are navy text with a gold
    leader to the bar top; later ones move up when they would overlap an earlier one."""
    days = panel.get("days") or []
    title = panel.get("title", "")
    if not days:
        return _empty(width, height, title)
    x0, x1, y0, y1 = 24, width - 4, 36, height - 16
    ticks = _ticks(panel.get("ymax") or max(_total(d) for d in days) * 1.15, 5)
    sy = lambda v: y1 - v / ticks[-1] * (y1 - y0)
    band = (x1 - x0) / len(days)
    cx = lambda i: x0 + band * (i + 0.5)
    score = panel.get("score")
    body = [_t(2, 7, title, 8.5, NAVY, weight=800)]
    if score is not None:
        label = panel.get("score_label") or "Score Narasi Positif 7 hari"
        body.append(_t(x1, 23, f"{label} {signed(score)}", 6.5, TONE_TEXT[tone(score)], "end", 800))
    for t in ticks:
        body += [_l(x0, sy(t), x1, sy(t), GRID, 0.7), _t(x0 - 5, sy(t), _tick(t), 6, MUTED, "end")]
    tops = []
    for i, d in enumerate(days):
        bars, top = _stack_bar(cx(i) - band * 0.3, band * 0.6, d, sy, y1)
        tops.append(top)
        body += bars + [_t(cx(i), y1 + 8, d["label"], 6.5, MUTED, "middle")]
    body.append(_l(x0, y1, x1, y1, AXIS, 1))
    placed = []
    for a in panel.get("annotations", ()):
        i = a["day"]
        lines = a["text"].count("\n") + 1
        w, h = tw(a["text"], 6.5) + 4, lines * 7.8
        x = min(max(cx(i) + a.get("dx", 0), x0 + w / 2), x1 - w / 2)
        bottom = min(tops[i] - 12 + a.get("dy", 0), y1 - 14)
        for px, pb, pw, ph in placed:
            if abs(px - x) < (pw + w) / 2 and bottom > pb - ph and bottom - h < pb:
                bottom = pb - ph - 2
        bottom = max(bottom, y0 + h - 6)
        placed.append((x, bottom, w, h))
        body += [_l(x, bottom + 2, cx(i), tops[i] - 2, GOLD, 0.9),
                 _t(x, bottom - h / 2, a["text"], 6.5, NAVY, "middle", halo=True)]
    return _svg(width, height, body, title)


def line_weekly(points, width=250, height=190, title="Score Narasi Positif per minggu"):
    """Weekly score line (MBG p13). points = [{label, value}]; labels above (>=0) or below (<0) the point."""
    if not points:
        return _empty(width, height, title)
    vals = [p["value"] for p in points]
    step = 20
    lo = min(math.floor(min(vals + [0]) / step) * step, -step)
    hi = max(math.ceil(max(vals + [0]) / step) * step, step)
    x0, x1, y0, y1 = 34, width - 12, 30, height - 34
    sy = lambda v: y1 - (v - lo) / (hi - lo) * (y1 - y0)
    sx = lambda i: x0 + 10 + i / max(len(points) - 1, 1) * (x1 - x0 - 20)
    body = [_t(4, 8, title, 8, NAVY, weight=800)] if title else []
    for t in range(lo, hi + 1, step):
        body += [_l(x0, sy(t), x1, sy(t), AXIS if t == 0 else GRID, 1 if t == 0 else 0.7),
                 _t(x0 - 6, sy(t), signed(t), 7, MUTED, "end")]
    body.append(f'<polyline points="{" ".join(f"{_f(sx(i))},{_f(sy(v))}" for i, v in enumerate(vals))}" '
                f'fill="none" stroke="{GOLD}" stroke-width="2.2" stroke-linejoin="round"/>')
    for i, p in enumerate(points):
        v = p["value"]
        body += [f'<circle cx="{_f(sx(i))}" cy="{_f(sy(v))}" r="3.4" fill="{GOLD}"/>',
                 _t(sx(i), sy(v) + (11 if v < 0 else -11), signed(v), 8, TONE_TEXT[tone(v)], "middle", 800),
                 _t(sx(i), y1 + 17, p["label"], 6.5, MUTED, "middle")]
    return _svg(width, height, body, title)


def stacked_100_rows(rows, categories, width=300, title="Porsi klaster per minggu"):
    """100% rows by category (MBG p13). categories = [{name, color}], rows = [{label, values: [...]}]
    in category order; legend below in three columns."""
    if not rows or not categories:
        return _empty(width, 160, title)
    top, pitch, bh = (22 if title else 4), 36, 22
    x0 = max(tw(r["label"], 7.5) for r in rows) + 10
    body = [_t(x0, 8, title, 8, NAVY, weight=800)] if title else []
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        body.append(_t(x0 - 6, cy, row["label"], 7.5, INK, "end"))
        total, x = sum(row["values"]) or 1, x0
        for v, cat in zip(row["values"], categories):
            w = v / total * (width - x0 - 4)
            body.append(_r(x, cy - bh / 2, w, bh, cat["color"]))
            if v / total >= 0.09:
                body.append(_t(x + w / 2, cy, f"{round(v / total * 100)}%", 7, _on(cat["color"]), "middle", 700))
            x += w
    y = top + len(rows) * pitch + 14
    col = max(tw(cat["name"], 6.5) for cat in categories) + 20
    ncol = max(1, min(3, int((width - 8) // col)))
    for i, cat in enumerate(categories):
        body += _legend(8 + (i % ncol) * col, y + (i // ncol) * 13, [(cat["name"], cat["color"])], 6.5)
    return _svg(width, y + -(-len(categories) // ncol) * 13 + 2, body, title)


def vbars(bars, stack=None, width=300, height=240, title=""):
    """Simple vertical bars with a value text on top (MBG p18), plus an optional 100% column
    stack = {label, pos, neu, neg}. bars = [{label, value, text?, highlight?: bool}]."""
    if not bars:
        return _empty(width, height, title or "Volume")
    x0, x1, y0, y1 = 8, width - (70 if stack else 8), (30 if title else 14), height - (44 if stack else 24)
    top = max(b["value"] for b in bars) or 1
    sy = lambda v: y1 - v / top * (y1 - y0 - 10)
    band = (x1 - x0) / len(bars)
    body = [_t(x0, 8, title, 7.5, NAVY, weight=800)] if title else []
    for i, b in enumerate(bars):
        cx = x0 + band * (i + 0.5)
        body += [_r(cx - band * 0.3, sy(b["value"]), band * 0.6, y1 - sy(b["value"]), POS if b.get("highlight") else NAVY),
                 _t(cx, sy(b["value"]) - 6, b.get("text", _tick(b["value"])), 7, NAVY, "middle", 800),
                 _t(cx, y1 + 9, b["label"], 6.5, MUTED, "middle")]
    body.append(_l(x0, y1, width - 4, y1, AXIS, 1))
    if stack:
        total, y, cx = _total(stack) or 1, y1, x1 + 36
        for k in ("pos", "neu", "neg"):
            h = (stack.get(k) or 0) / total * (y1 - y0 + 6)
            body.append(_r(cx - 24, y - h, 48, h, SENT[k]))
            if h >= 12:
                body.append(_t(cx, y - h / 2, f"{round((stack.get(k) or 0) / total * 100)}%", 7, _on(SENT[k]), "middle", 800))
            y -= h
        body.append(_t(cx, y1 + 13, stack["label"], 6, MUTED, "middle"))
        items = [("Positif", POS), ("Netral", NEU), ("Negatif", NEG)]
        body += _legend(width / 2 - _legend_w(items, 6.5) / 2, height - 8, items, 6.5)
    return _svg(width, height, body, title or "Volume")


# ---------- network ----------

def initials(name):
    """Fallback for a tokoh without a photo: "Syahganda Nainggolan" -> "SN"."""
    return "".join(w[0] for w in name.split() if w[:1].isalpha())[:2].upper()


def network(nodes, edges, width=600, height=540):
    """Tokoh/lembaga x klaster network (Media p11, MBG p14).
    nodes = [{id, kind: center|cluster|tokoh|institution, label, sub?, value? (text in a cluster circle),
              weight? (cluster size), tone: pos|neu|neg, photo?: data URI}]
    edges = [{source, target, weight, tone}]
    Layout is deterministic: the center node in the middle, clusters on an inner ring from 12 o'clock in
    the given order, tokoh and institutions on an outer ellipse near the clusters they link to."""
    if not nodes:
        return _empty(width, height, "Peta tokoh")
    uid = "n" + hashlib.md5(repr([(n["id"], n.get("label")) for n in nodes]).encode()).hexdigest()[:6]
    cx, cy = width / 2, height / 2
    pos = {}
    center = [n for n in nodes if n["kind"] == "center"]
    clusters = [n for n in nodes if n["kind"] == "cluster"]
    outer = [n for n in nodes if n["kind"] in ("tokoh", "institution")]
    for n in center:
        pos[n["id"]] = (cx, cy)
    r1 = min(width, height) * 0.27
    angle = {}
    for i, n in enumerate(clusters):
        a = -math.pi / 2 + i * 2 * math.pi / max(len(clusters), 1)
        angle[n["id"]] = a
        pos[n["id"]] = (cx + r1 * 1.12 * math.cos(a), cy + r1 * math.sin(a))
    want = []
    for i, n in enumerate(outer):
        vx = vy = 0.0
        for e in edges:
            other = e["target"] if e["source"] == n["id"] else e["source"] if e["target"] == n["id"] else None
            if other in angle:
                vx += e.get("weight", 1) * math.cos(angle[other])
                vy += e.get("weight", 1) * math.sin(angle[other])
        fallback = -math.pi / 2 + (i + 0.5) * 2 * math.pi / len(outer)
        want.append(math.atan2(vy, vx) if math.hypot(vx, vy) > 1e-6 else fallback)
    order = sorted(range(len(outer)), key=lambda i: (want[i] % (2 * math.pi), i))
    ang = [want[i] % (2 * math.pi) for i in order]
    gap = 2 * math.pi / max(len(outer), 1) * 0.9
    for _ in range(5000):  # spread neighbours on the ring until each pair is `gap` apart
        moved = False
        for j in range(len(ang) if len(ang) > 1 else 0):
            k = (j + 1) % len(ang)
            d = ang[k] - ang[j] + (2 * math.pi if k == 0 else 0)  # signed, so a crossed pair still counts
            if d < gap - 1e-4:
                ang[j] -= (gap - d) / 2
                ang[k] += (gap - d) / 2
                moved = True
        if not moved:
            break
    for i, a in zip(order, ang):
        pos[outer[i]["id"]] = (cx + width * 0.4 * math.cos(a), cy + height * 0.4 * math.sin(a))
    max_cw = max((n.get("weight") or 1 for n in clusters), default=1)
    max_ew = max((e.get("weight", 1) for e in edges), default=1)
    body, defs = [], []
    for e in sorted(edges, key=lambda e: e.get("weight", 1)):
        if e["source"] in pos and e["target"] in pos:
            (ax, ay), (bx, by) = pos[e["source"]], pos[e["target"]]
            w = 0.8 + 4.2 * e.get("weight", 1) / max_ew
            body.append(_l(ax, ay, bx, by, TONE_MARK.get(e.get("tone"), NEU_MARK), w, ' stroke-opacity="0.55"'))
    for i, n in enumerate(center + clusters + outer):
        x, y = pos[n["id"]]
        ring = TONE_MARK.get(n.get("tone"), NEU_MARK)
        if n["kind"] == "cluster":
            r = 15 + 13 * math.sqrt((n.get("weight") or 1) / max_cw)
            body += [f'<circle cx="{_f(x)}" cy="{_f(y)}" r="{_f(r)}" fill="{ring}"/>',
                     _t(x, y, n.get("value", ""), 9, "#fff", "middle", 800),
                     _t(x, y + r + 9 + 4.5 * n["label"].count("\n"), n["label"], 7.5, NAVY, "middle", 800, halo=True)]
            continue
        if n["kind"] == "institution":
            w = tw(n["label"], 7.5, True) + 20
            body += [_r(x - w / 2, y - 11, w, 22, "#fff", 6, f' stroke="{ring}" stroke-width="2"'),
                     _t(x, y, n["label"], 7.5, NAVY, "middle", 800)]
            if n.get("sub"):
                body.append(_t(x, y + 18, n["sub"], 6, MUTED, "middle"))
            continue
        r = 30 if n["kind"] == "center" else 17
        if n.get("photo"):
            defs.append(f'<clipPath id="{uid}c{i}"><circle cx="{_f(x)}" cy="{_f(y)}" r="{_f(r)}"/></clipPath>')
            body.append(f'<circle cx="{_f(x)}" cy="{_f(y)}" r="{_f(r)}" fill="#fff"/>'
                        f'<image href="{_attr(n["photo"])}" x="{_f(x - r)}" y="{_f(y - r)}" width="{_f(2 * r)}" '
                        f'height="{_f(2 * r)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#{uid}c{i})"/>')
        else:
            body += [f'<circle cx="{_f(x)}" cy="{_f(y)}" r="{_f(r)}" fill="{NAVY}"/>',
                     _t(x, y, initials(n["label"]), r * 0.62, RIM_GOLD, "middle", 800)]
        body += [f'<circle cx="{_f(x)}" cy="{_f(y)}" r="{_f(r + 1.6)}" fill="none" stroke="{ring}" stroke-width="3.2"/>',
                 _t(x, y + r + 10, n["label"], 7.5, NAVY, "middle", 800, halo=True)]
        if n.get("sub"):
            body.append(_t(x, y + r + 20, n["sub"], 6.5, MUTED, "middle", halo=True))
    return _svg(width, height, [f"<defs>{''.join(defs)}</defs>"] + body, "Peta tokoh dan klaster")


# ---------- scatter with logos ----------

def scatter_logos(points, width=560, height=440, x_label="Jumlah berita (skala log)",
                  y_label="Score Narasi Positif (positif − negatif, % berita)",
                  quadrants=("Volume kecil · cenderung positif", "Volume besar · cenderung positif",
                             "Volume kecil · cenderung kritis", "Volume besar · cenderung kritis"), y_range=None):
    """Media map (Media p13, MBG p16, Media v2 p22): log-x volume vs score; y_range = (lo, hi) fixes the y axis. points = [{name, x, y, logo?: data URI,
    badge?: text for outlets without a usable icon, tone}]. Tiles overlapping each other are pushed
    apart; a moved tile keeps a small dot at its true position and a leader line to it."""
    pts = [p for p in points if p.get("x", 0) > 0]
    if not pts:
        return _empty(width, height, "Peta kanal media")
    x0, x1, y0, y1 = 44, width - 8, 10, height - 34
    lx_lo, lx_hi = math.log10(min(p["x"] for p in pts) / 1.25), math.log10(max(p["x"] for p in pts) * 1.25)
    if lx_hi - lx_lo < 0.3:
        lx_lo, lx_hi = lx_lo - 0.15, lx_hi + 0.15
    ys = [p["y"] for p in pts]
    span = max(ys + [0]) - min(ys + [0])
    step = 20 if span <= 180 else 50
    lo = math.floor((min(ys + [0]) - 5) / step) * step
    hi = math.ceil((max(ys + [0]) + 5) / step) * step
    if y_range:
        lo, hi = y_range
    sx = lambda v: x0 + (math.log10(v) - lx_lo) / (lx_hi - lx_lo) * (x1 - x0)
    sy = lambda v: y1 - (v - lo) / (hi - lo) * (y1 - y0)
    body = [f'<g transform="translate(10 {_f((y0 + y1) / 2)}) rotate(-90)">{_t(0, 0, y_label, 7, MUTED, "middle")}</g>',
            _t((x0 + x1) / 2, height - 6, x_label, 7.5, MUTED, "middle")]
    for t in range(lo, hi + 1, step):
        body += [_l(x0, sy(t), x1, sy(t), AXIS if t == 0 else GRID, 1.2 if t == 0 else 0.7),
                 _t(x0 - 6, sy(t), signed(t).lstrip("+"), 7.5, MUTED, "end")]
    for t in (1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 40, 50, 70, 100, 150, 200, 300, 500, 700, 1000):
        if lx_lo <= math.log10(t) <= lx_hi:
            body += [_l(sx(t), y0, sx(t), y1, GRID, 0.7), _t(sx(t), y1 + 10, str(t), 7.5, MUTED, "middle")]
    xs = sorted(p["x"] for p in pts)
    med = (xs[(len(xs) - 1) // 2] + xs[len(xs) // 2]) / 2
    body.append(_l(sx(med), y0, sx(med), y1, "#9AA3AE", 1, ' stroke-dasharray="4 3"'))
    for (txt, anchor, qx, qy, color) in zip(quadrants, ("start", "end", "start", "end"),
                                           (x0 + 6, x1 - 6, x0 + 6, x1 - 6), (y0 + 6, y0 + 6, y1 - 6, y1 - 6),
                                           (POS, POS, NEG, NEG)):
        body.append(_t(qx, qy, txt, 7.5, color, anchor, 800, halo=True))
    items = []  # [x, y, w, h, true_x, true_y, point]; (x, y) = tile centre, name label below the tile
    for p in sorted(pts, key=lambda p: (-p["x"], p["name"])):
        w, h = ((24, 24) if p.get("logo") else (tw(p.get("badge") or p["name"], 6.5, True) + 10, 14))
        items.append([sx(p["x"]), sy(p["y"]), w, h, sx(p["x"]), sy(p["y"]), p])
    box = lambda it: (max(it[2], tw(it[6]["name"], 6) + 2) / 2, it[3] / 2 + 10)  # half-extents incl. label
    for _ in range(120):
        moved = False
        for a in range(len(items)):
            for b in range(a + 1, len(items)):
                A, B = items[a], items[b]
                (aw, ah), (bw, bh) = box(A), box(B)
                ox = aw + bw + 2 - abs(A[0] - B[0])
                oy = ah + bh + 2 - abs((A[1] + 5) - (B[1] + 5))
                if ox > 0 and oy > 0:
                    moved = True
                    if oy < ox:
                        d = (oy / 2 + 0.5) * (1 if B[1] >= A[1] else -1)
                        A[1] -= d
                        B[1] += d
                    else:
                        d = (ox / 2 + 0.5) * (1 if B[0] >= A[0] else -1)
                        A[0] -= d
                        B[0] += d
        for it in items:
            hw, _ = box(it)
            it[0] = min(max(it[0], x0 + hw), x1 - hw)
            it[1] = min(max(it[1], y0 + it[3] / 2 + 2), y1 - it[3] / 2 - 14)
        if not moved:
            break
    for x, y, w, h, tx, ty, p in items:
        color = TONE_MARK.get(p.get("tone"), NEU_MARK)
        if math.hypot(x - tx, y - ty) > 6:
            body += [_l(tx, ty, x, y, color, 0.8, ' stroke-opacity="0.7"'),
                     f'<circle cx="{_f(tx)}" cy="{_f(ty)}" r="2.6" fill="{color}"/>']
    for x, y, w, h, tx, ty, p in items:
        color = TONE_MARK.get(p.get("tone"), NEU_MARK)
        body.append(_r(x - w / 2, y - h / 2, w, h, "#fff", 3, f' stroke="{color}" stroke-width="1.3"'))
        if p.get("logo"):
            body.append(f'<image href="{_attr(p["logo"])}" x="{_f(x - w / 2 + 2.5)}" y="{_f(y - h / 2 + 2.5)}" '
                        f'width="{_f(w - 5)}" height="{_f(h - 5)}" preserveAspectRatio="xMidYMid meet"/>')
        else:
            body.append(_t(x, y, p.get("badge") or p["name"], 6.5, NAVY, "middle", 800))
        body.append(_t(x, y + h / 2 + 6.5, p["name"], 6, INK, "middle", halo=True))
    return _svg(width, height, body, "Peta kanal media")


# ---------- Daily Brief Lite (26 Okt 2026 reference, A4 landscape) ----------

BAND = {"rendah": "#EEF1F6", "sedang": "#FBF3E2", "tinggi": "#FBE6E4"}
QUAD = {  # quadrant: (background, bubble, label colour)
    "krisis": ("#FDECEA", "#E8322A", "#D22B22"), "amplifikasi": ("#E5F2EF", "#2E8B84", "#2E8B84"),
    "pantau": ("#EEF1F5", "#A3ACBB", "#7D8796"), "peluang": ("#FBF1DE", "#C89B34", "#B8912F"),
}
QUAD_NAME = {"krisis": "KRISIS PRIORITAS", "amplifikasi": "AMPLIFIKASI", "pantau": "PANTAU", "peluang": "PELUANG"}


def score_text(v, indicative=False):
    """A MAS/PRS cell: +6,8 / −30,0* (* = indikatif); None = no data yet ("—")."""
    return "—" if v is None else snum(v) + ("*" if indicative else "")


def snum(v, d=1):
    """+6,8 / −30,0 / 0,0 (one decimal, real minus sign)."""
    s = num(abs(v), d)
    return f"+{s}" if v > 0 else (f"−{s}" if v < 0 else s)


def vm_bars(rows, prev_label="", width=520):
    """Viral Meter per issue on tier bands (Lite p4). rows = [{label, vm, prev?}]; a navy tick marks the
    previous edition and the delta follows the value in brackets; no prev = new issue (no tick, no delta). The value
    sits past the bar or the tick, whichever ends later, so the tick never covers it."""
    if not rows:
        return _empty(width, 160, "Viral Meter per isu")
    size, pitch, bh, top = 7.5, 17, 11, 4
    x0 = min(width * 0.42, max(tw(r["label"], size) for r in rows) + 10)
    x1 = width - 96
    sx = lambda v: x0 + max(0, min(v, 100)) / 100 * (x1 - x0)
    bottom = top + len(rows) * pitch
    body = [_r(sx(a), 0, sx(b) - sx(a), bottom + 4, BAND[t]) for a, b, t in ((0, 55, "rendah"), (55, 72, "sedang"), (72, 100, "tinggi"))]
    for i, row in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        v, prev = row["vm"], row.get("prev")
        end = num(v) + (f"  ({snum(v - prev)})" if prev is not None else "")
        body += [_t(x0 - 6, cy, row["label"], size, INK, "end"),
                 _r(x0, cy - bh / 2, sx(v) - x0, bh, TIER_COLOR[tier_of(v)]),
                 _t(max(sx(v), sx(prev) + 1.2 if prev is not None else 0) + 5, cy, end, size, INK, weight=800)]
        if prev is not None:
            body.append(_l(sx(prev), cy - bh / 2 - 3, sx(prev), cy + bh / 2 + 3, NAVY, 2.4))
    body.append(_l(x0, bottom + 4, width - 4, bottom + 4, AXIS, 0.8))
    for t in (0, 55, 72, 100):
        body.append(_t(sx(t), bottom + 16, str(t), 7.5, MUTED, "middle"))
    note = "Viral Meter (0–100)" + (f" · angka dalam kurung = selisih dari edisi {prev_label}; tanpa kurung = isu baru dipantau" if prev_label else "")
    body.append(_t((x0 + width) / 2, bottom + 31, note, 7.5, MUTED, "middle"))
    items = [("Tinggi (>72)", RED), ("Sedang (55–72)", GOLD), ("Rendah (≤55)", TIER_LOW)]
    lx = x0
    for label, color in items:
        body += [_r(lx, bottom + 54, 18, 6, color), _t(lx + 24, bottom + 57, label, 7, INK)]
        lx += 24 + tw(label, 7) + 26
    if prev_label:
        body += [_l(lx + 2, bottom + 51, lx + 2, bottom + 63, NAVY, 2.4), _t(lx + 12, bottom + 57, f"Posisi {prev_label}", 7, INK)]
    return _svg(width, bottom + 66, body, "Viral Meter per isu")


def quadrant_of(x, vm, median):
    return ("krisis" if x < 0 else "amplifikasi") if vm >= median else ("pantau" if x < 0 else "peluang")


def quadrant(points, median_vm, axis="PRS (Public Reaction Score)", width=700, height=520, short=None):
    """Topic quadrant (Lite p5): x = stance score −100..+100 (PRS, or MAS as the fallback), y = Viral Meter,
    bubble area = 24 h volume. points = [{label, vm, x, volume, indicative?}]. Labels sit in white boxes
    placed greedily around their bubble and joined by a leader line when moved off it."""
    if not points:
        return _empty(width, height, "Peta kuadran topik")
    x0, x1, y0, y1 = 64, width - 10, 10, height - 58
    vms = [p["vm"] for p in points]
    lo, hi = math.floor((min(vms) - 6) / 10) * 10, math.ceil((max(vms) + 6) / 10) * 10
    sx = lambda v: x0 + (max(-100, min(v, 100)) + 100) / 200 * (x1 - x0)
    sy = lambda v: y1 - (v - lo) / (hi - lo) * (y1 - y0)
    sy_inv = lambda py: lo + (y1 - py) / (y1 - y0) * (hi - lo)
    mx, my = sx(0), sy(median_vm)
    body = [_r(x0, y0, mx - x0, my - y0, QUAD["krisis"][0]), _r(mx, y0, x1 - mx, my - y0, QUAD["amplifikasi"][0]),
            _r(x0, my, mx - x0, y1 - my, QUAD["pantau"][0]), _r(mx, my, x1 - mx, y1 - my, QUAD["peluang"][0])]
    for q, x, y, a in (("krisis", x0 + 8, y0 + 14, "start"), ("amplifikasi", x1 - 8, y0 + 14, "end"),
                       ("pantau", x0 + 8, y1 - 12, "start"), ("peluang", x1 - 8, y1 - 12, "end")):
        body.append(_t(x, y, QUAD_NAME[q], 10, QUAD[q][2], a, 800))
    body += [_l(mx, y0, mx, y1, NAVY, 1.2, ' stroke-dasharray="4 3"'), _l(x0, my, x1, my, NAVY, 1.2, ' stroke-dasharray="4 3"'),
             _t(x1 - 6, my - 7, f"median {num(median_vm)}", 7.5, MUTED, "end")]
    for t in range(lo, hi + 1, 10):
        body.append(_t(x0 - 8, sy(t), str(t), 8, MUTED, "end"))
    for t in (-100, -50, 0, 50, 100):
        body.append(_t(sx(t), y1 + 12, snum(t, 0) if t else "0", 8, MUTED, "middle"))
    body += [_t(x0, y1 + 26, "kontra pemerintah", 7.5, MUTED),
             _t(x1, y1 + 26, "pro pemerintah", 7.5, MUTED, "end"),
             _t((x0 + x1) / 2, y1 + 44, f"{axis}: −100 kontra s.d. +100 pro pemerintah   ·   * = indikatif", 7.5, MUTED, "middle"),
             f'<text font-size="8" fill="{MUTED}" text-anchor="middle" transform="translate(14 {_f((y0 + y1) / 2)}) rotate(-90)">Viral Meter (0–100)</text>']
    vmax = max(p.get("volume") or 0 for p in points) or 1
    bub = []
    for p in sorted(points, key=lambda p: -(p.get("volume") or 0)):  # big first, small on top
        r = 6 + 13 * math.sqrt((p.get("volume") or 0) / vmax)
        cx, cy = sx(p["x"]), sy(p["vm"])
        bub.append((cx, cy, r))
        body.append(f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{_f(r)}" fill="{QUAD[quadrant_of(p["x"], p["vm"], median_vm)][1]}" '
                    f'fill-opacity="0.85" stroke="#fff" stroke-width="1.5"/>')
    bubble = {id(p): b for p, b in zip(sorted(points, key=lambda p: -(p.get("volume") or 0)), bub)}
    fixed = [(x0, y0, 150, 24), (x1 - 120, y0, 120, 24), (x0, y1 - 22, 90, 22), (x1 - 90, y1 - 22, 90, 22),
             (x1 - 70, my - 14, 70, 12)]  # quadrant names and the median note
    items = []
    for p in points:
        name = p["label"] + ("*" if p.get("indicative") else "")
        sub = f"VM {num(p['vm'])} · {short or axis.split(' ')[0]} {snum(p['x'])}"
        items.append({"name": name, "sub": sub, "w": max(tw(name, 7.5, True), tw(sub, 7)) * 1.08 + 8, "h": 24,
                      "c": bubble[id(p)]})
    # Most crowded bubbles choose first: they have the fewest good spots.
    items.sort(key=lambda it: -sum(math.hypot(it["c"][0] - c[0], it["c"][1] - c[1]) < 70 for c in bub))
    for it in items:
        cx, cy, r = it["c"]
        it["cands"] = [(cx + d * math.cos(math.radians(a)) - it["w"] / 2, cy + d * math.sin(math.radians(a)) - it["h"] / 2)
                       for d in range(int(r) + 2, int(r) + 160, 5) for a in range(0, 360, 15)]
    for it in items:
        it["box"] = None
    side = lambda x, y: (x < mx, y < my)
    away = lambda b, c: 250 * (side(b[0] + b[2] / 2, b[1] + b[3] / 2) != side(c[0], c[1]))  # label in another quadrant
    for _ in range(3):  # greedy pass, then re-place each label against all the others
        for it in items:
            others = [(o["box"], _leader(o["box"], o["c"])) for o in items if o is not it and o["box"]]
            it["box"] = min((b for b in ((bx, by, it["w"], it["h"]) for bx, by in it["cands"])
                             if x0 + 2 <= b[0] and b[0] + b[2] <= x1 - 2 and y0 + 2 <= b[1] and b[1] + b[3] <= y1 - 2),
                            key=lambda b: _label_cost(b, it["c"], others, bub, fixed) + away(b, it["c"]))
    for it in items:
        seg = _leader(it["box"], it["c"])
        if seg:
            body.append(_l(*seg, "#5B6676", 0.9))
    for it in items:  # no box: a halo in the quadrant's own tint keeps text legible
        bx, by, w, h = it["box"]
        tint = QUAD[quadrant_of((bx + w / 2 - mx) or 1, sy_inv(by + h / 2), median_vm)][0]
        body += [_t(bx + w / 2, by + 7.5, it["name"], 7.5, NAVY, "middle", 800, halo=tint),
                 _t(bx + w / 2, by + 17.5, it["sub"], 7, INK, "middle", halo=tint)]
    return _svg(width, height, body, "Peta kuadran topik")


def share_donut(items, center="", sub="", size=96):
    """Issue-share donut (Lite p3): items = [{label, pct}] in legend order, CATEGORY colours."""
    return donut([{"value": it["pct"], "color": CATEGORY[i % len(CATEGORY)]} for i, it in enumerate(items)], center, sub, size=size)


def topic_bars(rows, width=250):
    """Share & sentiment per topic (Lite p3): rows = [{label, pct, pos, neu, neg}], pos/neu/neg = % of that topic;
    bar length = pct. pos None = tone not measured yet (social posts): a plain grey bar, and no legend when no row has one."""
    toned = any(r["pos"] is not None for r in rows)
    return hbar_count_sentiment([{"label": r["label"], "end": pct(r["pct"]),
                                  **({k: r["pct"] * r[k] / 100 for k in ("pos", "neu", "neg")} if r["pos"] is not None
                                     else {"neu": r["pct"]})} for r in rows],
                                order=("pos", "neu", "neg"), width=width, axis=False, label_size=6.6, bar_h=10, pitch=16.5,
                                legend=toned)


def sentiment_donut(pos, neg, neu, size=130, small_n=None):
    """Lite p6: the larger of positif/negatif is printed in the centre in its colour. small_n = a sample too small to
    read as a share (one article would print 100%): a plain grey ring, the centre names the count."""
    lead_neg = neg >= pos
    segments = [{"value": pos, "color": POS}, {"value": neg, "color": NEG}, {"value": neu, "color": "#E3E6EB"}]
    if small_n is not None:
        return donut([{"value": 1, "color": "#E3E6EB", "label_color": "#E3E6EB"}], f"{small_n} berita", "sampel kecil",
                     size=size, ring=0.34, center_color=MUTED, center_size=15)
    return donut(segments, pct(neg if lead_neg else pos), "negatif" if lead_neg else "positif", size=size, ring=0.34,
                 center_color=NEG if lead_neg else POS, center_size=17)


# ---------- quadrant label placement ----------

def _leader(box, c):
    """Leader line from the bubble's edge to the nearest point of its label; None when the label touches the bubble."""
    (bx, by, w, h), (cx, cy, r) = box, c
    ex, ey = min(max(cx, bx), bx + w), min(max(cy, by), by + h)
    d = math.hypot(ex - cx, ey - cy)
    if d <= r + 3:
        return None
    return cx + (ex - cx) / d * r, cy + (ey - cy) / d * r, ex, ey


def _overlap(a, b, pad=3):
    return max(0, min(a[0] + a[2], b[0] + b[2]) + pad - max(a[0], b[0])) * max(0, min(a[1] + a[3], b[1] + b[3]) + pad - max(a[1], b[1]))


def _circle_hits_box(c, b):
    cx, cy, r = c
    return r - math.hypot(min(max(cx, b[0]), b[0] + b[2]) - cx, min(max(cy, b[1]), b[1] + b[3]) - cy)


def _seg_circle(seg, c):
    x1, y1, x2, y2 = seg
    cx, cy, r = c
    dx, dy = x2 - x1, y2 - y1
    t = max(0, min(1, ((cx - x1) * dx + (cy - y1) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.hypot(x1 + t * dx - cx, y1 + t * dy - cy) < r - 1


def _seg_seg(a, b):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    p1, p2, p3, p4 = (a[0], a[1]), (a[2], a[3]), (b[0], b[1]), (b[2], b[3])
    return o(p1, p2, p3) * o(p1, p2, p4) < 0 and o(p3, p4, p1) * o(p3, p4, p2) < 0


def _seg_box(seg, b, pad=2):
    x0, y0, x1, y1 = b[0] - pad, b[1] - pad, b[0] + b[2] + pad, b[1] + b[3] + pad
    if any(x0 < x < x1 and y0 < y < y1 for x, y in ((seg[0], seg[1]), (seg[2], seg[3]))):
        return True
    return any(_seg_seg(seg, e) for e in ((x0, y0, x1, y0), (x1, y0, x1, y1), (x1, y1, x0, y1), (x0, y1, x0, y0)))


def _label_cost(box, c, others, bubbles, fixed):
    """Lower is better: overlaps and crossings cost far more than distance, so a label walks away from the crowd
    only as far as it must. others = [(label box, its leader or None)]."""
    cost = 0.0
    for obox, _ in others:
        cost += 40 * _overlap(box, obox)
    for f in fixed:
        cost += 20 * _overlap(box, f, 0)
    for b in bubbles:
        hit = _circle_hits_box(b, box)
        if hit > 0:
            cost += (600 if b == c else 45) * hit
            if b != c and box[0] - 2 <= b[0] <= box[0] + box[2] + 2 and box[1] - 2 <= b[1] <= box[1] + box[3] + 2:
                cost += 400  # covering another bubble's centre reads as that bubble's label
    gap = lambda b: -_circle_hits_box(b, box)  # label edge to bubble edge, < 0 when they overlap
    own = gap(c)
    cost += 700 * sum(b != c and gap(b) < own - 2 for b in bubbles)  # nearer another bubble: reads as its label
    seg = _leader(box, c)
    if seg:
        d = math.hypot(seg[2] - seg[0], seg[3] - seg[1])
        cost += 3 * d + 60 * (d / 40) ** 2  # long leaders get expensive fast: a label stays by its bubble
        for obox, oseg in others:
            if _seg_box(seg, obox):
                cost += 400
            if oseg and _seg_seg(seg, oseg):
                cost += 120
        cost += 90 * sum(_seg_circle(seg, b) for b in bubbles if b != c)
    for _, oseg in others:  # someone else's leader through this label
        if oseg and _seg_box(oseg, box):
            cost += 400
    return cost


def line_band(panel, width=300, height=150):
    """Weekly MAS line for one tokoh (Media v2 p16): grey band = berimbang (−10..+20), dots by tone, hollow =
    indicative week, annotations in white boxes above/below their point with a leader.
    panel = {title, points: [{v, hollow?}], x_labels: {index: label}, annotations: [{i, text, above?}], ymin?, ymax?};
    a week with v None (no data yet) has no dot and breaks the line."""
    pts = panel.get("points") or []
    if not pts:
        return _empty(width, height, panel.get("title", ""))
    lo, hi = panel.get("ymin", -50), panel.get("ymax", 50)
    x0, x1, y0, y1 = 28, width - 8, 30, height - 20
    sx = lambda i: x0 + i / max(len(pts) - 1, 1) * (x1 - x0)
    sy = lambda v: y1 - (max(lo, min(v, hi)) - lo) / (hi - lo) * (y1 - y0)
    body = [_t(2, 8, panel.get("title", ""), 8.5, NAVY, weight=800),
            _r(x0, sy(20), x1 - x0, sy(-10) - sy(20), "#EEF1F5")]
    for t in range(lo, hi + 1, 25):
        body += [_l(x0, sy(t), x1, sy(t), GRID if t else AXIS, 0.6), _t(x0 - 6, sy(t), _tick(t), 6.5, MUTED, "end")]
    for i, lab in (panel.get("x_labels") or {}).items():
        x = sx(int(i))  # a label at either end is kept inside the panel (it was clipped: "19 Ok")
        x = min(max(x, tw(lab, 6.5) / 2 + 1), width - tw(lab, 6.5) / 2 - 1)
        body.append(_t(x, y1 + 11, lab, 6.5, MUTED, "middle"))
    runs = [[]]
    for i, p in enumerate(pts):
        if p["v"] is None:
            runs.append([])
        else:
            runs[-1].append(f"{_f(sx(i))},{_f(sy(p['v']))}")
    body += [f'<polyline points="{" ".join(r)}" fill="none" stroke="{NAVY}" stroke-width="1.6"/>' for r in runs if len(r) > 1]
    for i, p in enumerate(pts):
        if p["v"] is None:
            continue
        c = TONE_MARK[tone(p["v"])]
        fill = "#fff" if p.get("hollow") else c
        body.append(f'<circle cx="{_f(sx(i))}" cy="{_f(sy(p["v"]))}" r="3.1" fill="{fill}" stroke="{c}" stroke-width="1.3"/>')
    for a in panel.get("annotations", ()):
        i, text = a["i"], a["text"]
        if pts[i]["v"] is None:
            continue
        lines = text.split("\n")
        w, h = max(tw(ln, 6.2) for ln in lines) + 8, len(lines) * 7.6 + 4
        px, py = sx(i), sy(pts[i]["v"])
        bx = min(max(px - w / 2, x0), x1 - w)
        by = py - 12 - h if a.get("above") else py + 12
        body += [_l(px, py + (-4 if a.get("above") else 4), px, by + (h if a.get("above") else 0), MUTED, 0.6),
                 _r(bx, by, w, h, "#fff", 2, f' stroke="{AXIS}" stroke-width="0.6"'),
                 _t(bx + w / 2, by + h / 2, text, 6.2, INK, "middle")]
    return _svg(width, height, body, panel.get("title", ""))


def prs_mas_bars(rows, width=300):
    """PRS bar (red kontra / teal pro, from 0) with the MAS as a gold diamond, values in two columns (Media v2 p24).
    rows = [{label, prs, prs_indicative?, mas}], −100..+100; a None score (PRS without comment data) draws no mark and "—"."""
    if not rows:
        return _empty(width, 200, "PRS dan MAS per isu")
    size, pitch, bh, top = 7, 13.6, 7.5, 26
    x0 = max(tw(r["label"], size) for r in rows) + 8
    x1 = width - 74
    sx = lambda v: x0 + (max(-100, min(v, 100)) + 100) / 200 * (x1 - x0)
    bottom = top + len(rows) * pitch
    body = [_r(x0, 3, 7, 7, NEG), _t(x0 + 10, 6.5, "PRS (reaksi publik)", 6.3, INK),
            f'<path d="M{_f(x0 + 92)} 6.5 l3.5 -3.5 l3.5 3.5 l-3.5 3.5 z" fill="{GOLD}"/>', _t(x0 + 102, 6.5, "MAS (judul berita)", 6.3, INK),
            _t(x1 + 8, top - 8, "PRS", 6.3, MUTED), _t(x1 + 42, top - 8, "MAS", 6.3, MUTED),
            _l(sx(0), top - 2, sx(0), bottom, AXIS, 0.8)]
    for i, r in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        v, m = r["prs"], r["mas"]
        body.append(_t(x0 - 5, cy, r["label"], size, INK, "end"))
        if v is not None:
            a, b = sorted((sx(0), sx(v)))
            body.append(_r(a, cy - bh / 2, b - a, bh, NEG if v < 0 else POS))
        if m is not None:
            body.append(f'<path d="M{_f(sx(m) - 3.5)} {_f(cy)} l3.5 -3.5 l3.5 3.5 l-3.5 3.5 z" fill="{GOLD}"/>')
        body += [_t(x1 + 8, cy, score_text(v, r.get("prs_indicative")), 6.6, TONE_TEXT[tone(v)], weight=700),
                 _t(x1 + 42, cy, score_text(m), 6.6, TONE_TEXT[tone(m)], weight=700)]
    for t in (-100, -50, 0, 50, 100):
        body.append(_t(sx(t), bottom + 9, snum(t, 0) if t else "0", 6.3, MUTED, "middle"))
    body += [_t(sx(-100), bottom + 18, "kontra", 6, MUTED, "middle"), _t(sx(100), bottom + 18, "pro", 6, MUTED, "middle")]
    return _svg(width, bottom + 24, body, "PRS dan MAS per isu")


# ---------- Peta Pernyataan Pejabat (26 Okt 2026 reference, 16:9) ----------

PJ_TONE = {"neg": "#C8231A", "neu": "#7F8A9A", "pos": "#1F7A6E"}


def _pj_tone(v):
    return "neu" if v is None or -10 < v < 10 else ("pos" if v >= 10 else "neg")


def scatter_labels(points, x_range, y_range, width=560, height=380, quadrants=None, median_y=None, median_label="",
                   x_label="", y_label="", diamond=None, zoom_box=None):
    """Labelled scatter on tinted quadrants (Peta Pejabat p5 main/zoom panels, p21 channels).
    points = [{label, x, y, r?, initials?, style: filled|dashed|dot, tone?}]; quadrants = {tl, tr, bl, br: (name, fill, ink)}
    split at x = 0 and y = median_y; diamond = {label, x, y} (the issue itself); zoom_box = (x0, x1, y0, y1) drawn dashed.
    Labels are placed with the quadrant chart's cost function (no overlaps, short leaders)."""
    X0, X1, Y0, Y1 = 46, width - 10, 12, height - 40
    (xa, xb), (ya, yb) = x_range, y_range
    sx = lambda v: X0 + (v - xa) / (xb - xa) * (X1 - X0)
    sy = lambda v: Y1 - (v - ya) / (yb - ya) * (Y1 - Y0)
    body = []
    mx, my = sx(0), sy(median_y if median_y is not None else ya)
    if quadrants:
        for key, (x, y, w, h) in {"tl": (X0, Y0, mx - X0, my - Y0), "tr": (mx, Y0, X1 - mx, my - Y0),
                                  "bl": (X0, my, mx - X0, Y1 - my), "br": (mx, my, X1 - mx, Y1 - my)}.items():
            if key in quadrants and w > 0 and h > 0:
                name, fill, ink = quadrants[key]
                body.append(_r(x, y, w, h, fill))
                if name:
                    body.append(_t(x + 6 if key[1] == "l" else x + w - 6, y + 10 if key[0] == "t" else y + h - 9, name, 8,
                                   ink, "start" if key[1] == "l" else "end", 800))
    step_x = 10 if xb - xa <= 40 else 20
    for t in range(int(math.ceil(xa / step_x) * step_x), int(xb) + 1, step_x):
        body.append(_t(sx(t), Y1 + 10, f"{t:+d}".replace("-", "−").replace("+0", "0") if t else "0", 7, MUTED, "middle"))
    step_y = 5 if yb - ya <= 40 else 20
    for t in range(int(math.ceil(ya / step_y) * step_y), int(yb) + 1, step_y):
        body.append(_t(X0 - 6, sy(t), str(t), 7, MUTED, "end"))
    body += [_l(X0, Y1, X1, Y1, AXIS, 0.8), _l(X0, Y0, X0, Y1, AXIS, 0.8), _l(sx(0), Y0, sx(0), Y1, "#8D97A8", 0.8)]
    if median_y is not None and ya < median_y < yb:
        body += [_l(X0, my, X1, my, "#C8231A", 0.9, ' stroke-dasharray="4 3"'),
                 _t(X1 - 4, my - 6, median_label, 6.8, "#C8231A", "end")]
    if x_label:
        body.append(_t((X0 + X1) / 2, Y1 + 24, x_label, 7.2, INK, "middle"))
    if y_label:
        body.append(f'<text font-size="7.2" fill="{INK}" text-anchor="middle" transform="translate(12 {_f((Y0 + Y1) / 2)}) rotate(-90)">{escape(y_label)}</text>')
    if zoom_box:
        a, b, c, d = zoom_box
        body.append(_r(sx(a), sy(d), sx(b) - sx(a), sy(c) - sy(d), "none", 0, ' stroke="#2B3A55" stroke-width="0.8" stroke-dasharray="3 2"'))
    bub, items = [], []
    for p in points:
        cx, cy = sx(p["x"]), sy(p["y"])
        r = p.get("r", 9)
        color = PJ_TONE[p.get("tone") or _pj_tone(p["x"])]
        style = p.get("style", "filled")
        if style == "filled":
            body.append(f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{_f(r)}" fill="{color}" stroke="#fff" stroke-width="1.6"/>')
        elif style == "dashed":
            body.append(f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{_f(r)}" fill="#fff" stroke="{color}" stroke-width="1.2" stroke-dasharray="2.5 1.8"/>')
        else:
            body.append(f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{_f(r)}" fill="#fff" stroke="#55627A" stroke-width="1"/>')
        if p.get("initials"):
            body.append(_t(cx, cy, p["initials"], max(5, r * 0.62), "#fff" if style == "filled" else color, "middle", 800))
        bub.append((cx, cy, r))
        if p.get("label"):
            items.append({"name": p["label"], "c": (cx, cy, r), "bold": style == "filled"})
    if diamond:
        cx, cy = sx(diamond["x"]), sy(diamond["y"])
        body.append(f'<path d="M{_f(cx)} {_f(cy - 11)} L{_f(cx + 11)} {_f(cy)} L{_f(cx)} {_f(cy + 11)} L{_f(cx - 11)} {_f(cy)} Z" '
                    f'fill="#C8231A" stroke="#2B3A55" stroke-width="1.2"/>')
        bub.append((cx, cy, 11))
        items.append({"name": diamond["label"], "c": (cx, cy, 11), "bold": True})
    for it in items:
        it["w"], it["h"] = tw(it["name"], 7.2, it["bold"]) * 1.06 + 4, 10
        cx, cy, r = it["c"]
        it["cands"] = [(cx + d * math.cos(math.radians(a)) - it["w"] / 2, cy + d * math.sin(math.radians(a)) - it["h"] / 2)
                       for d in range(int(r) + 4, int(r) + 120, 6) for a in range(0, 360, 20)]
        it["box"] = None
    fixed = [(X0, Y0, 110, 16), (X1 - 110, Y0, 110, 16), (X0, Y1 - 16, 90, 16), (X1 - 90, Y1 - 16, 90, 16)]
    for _ in range(2):
        for it in items:
            others = [(o["box"], _leader(o["box"], o["c"])) for o in items if o is not it and o["box"]]
            # prefer the right-hand side, as the reference labels do
            it["box"] = min((b for b in ((bx, by, it["w"], it["h"]) for bx, by in it["cands"])
                             if X0 + 2 <= b[0] and b[0] + b[2] <= X1 - 2 and Y0 + 2 <= b[1] and b[1] + b[3] <= Y1 - 2),
                            key=lambda b: _label_cost(b, it["c"], others, bub, fixed) + (0 if b[0] > it["c"][0] else 25))
    for it in items:
        seg = _leader(it["box"], it["c"])
        if seg:
            body.append(_l(*seg, "#8D97A8", 0.6))
    for it in items:
        bx, by, w, h = it["box"]
        body.append(_t(bx + w / 2, by + h / 2, it["name"], 7.2, INK, "middle", 800 if it["bold"] else 400, halo="#FFFFFF"))
    return _svg(width, height, body, "Peta kuadran")


def diverging_values(rows, width=360, x_range=(-40, 100)):
    """PTS per pejabat (Peta Pejabat p22): bars from 0, green ≥ +10 / red ≤ −10 / grey, value at the bar end.
    rows = [{label, value, indicative?, gold?}]"""
    if not rows:
        return _empty(width, 200, "PTS per pejabat")
    size, pitch, bh, top = 7, 15.6, 9.5, 4
    x0 = max(tw(r["label"], size) for r in rows) + 10
    x1 = width - 34
    lo, hi = x_range
    sx = lambda v: x0 + (max(lo, min(v, hi)) - lo) / (hi - lo) * (x1 - x0)
    bottom = top + len(rows) * pitch
    body = []
    for t in range(lo, hi + 1, 20):
        body += [_l(sx(t), top, sx(t), bottom, GRID, 0.6, ' stroke-dasharray="2 2"'),
                 _t(sx(t), bottom + 10, f"{t}".replace("-", "−") if t <= 0 else f"{t}", 7, MUTED, "middle")]
    body.append(_l(sx(0), top, sx(0), bottom, "#2B3A55", 0.9))
    for i, r in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        v = r["value"]
        a, b = sorted((sx(0), sx(v)))
        body += [_t(x0 - 5, cy, r["label"], size, GOLD if r.get("gold") else INK, "end", 700 if r.get("gold") else 400),
                 _r(a, cy - bh / 2, max(b - a, 0.6), bh, PJ_TONE[_pj_tone(v)] if abs(v) >= 10 else "#8D97A8")]
        lab = ("±0,0" if v == 0 else snum(v)) + ("*" if r.get("indicative") else "")
        body.append(_t(b + 3 if v >= 0 else a - 3, cy, lab, 6.6, INK, "start" if v >= 0 else "end"))
    return _svg(width, bottom + 16, body, "PTS per pejabat")


# ---------- Analisis Topik (custom-topic policy analysis, A4 portrait) ----------
# Blocks of the topik fixture name colours by role; the chart reads them from here.
TOPIK_COLOR = {"blue": "#1F4E9C", "navy": NAVY, "red": NEG, "gold": GOLD, "green": POS, "teal": TEAL,
               "grey": "#8A93A0", "lightblue": "#7FA7D9", "black": "#1B1F24"}


def _tc(name):
    return TOPIK_COLOR.get(name, name or NAVY)


def _span_ticks(lo, hi, n=5):
    """Round ticks inside [lo, hi] (both ends may be negative)."""
    raw = (hi - lo) / n
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw - 1e-9)
    t = math.ceil(lo / step - 1e-9) * step
    out = []
    while t <= hi + 1e-9:
        out.append(round(t, 6))
        t += step
    return out


def _tk(v):
    return ("−" if v < 0 else "") + (f"{abs(v):,.0f}".replace(",", ".") if float(v).is_integer() else num(abs(v)))


def topik_lines(x, series, width=720, height=220, y=None, y2=None, events=(), notes=(), legend="inside",
                x_title="", value_labels=False):
    """Lines over a shared x (labels, "" = no tick label). series = [{name, values: [float | None], color,
    width?, axis: "right"?, points?, connect? (bridge gaps, for surveys)}]; events = [{i (float ok), label, dashed?}] as dotted verticals with a
    gold tag; notes = [{i, text, below?}] pinned to the first series."""
    left = [v for s in series if s.get("axis") != "right" for v in s["values"] if v is not None]
    right = [v for s in series if s.get("axis") == "right" for v in s["values"] if v is not None]
    if not left and not right:
        return _empty(width, height, "Grafik garis")
    n = len(x)
    lo, hi = y or (min(left), max(left))
    x0, x1 = 44, width - (44 if right else 12)
    y0, y1 = 22 if any(e.get("label") for e in events) else 10, height - (34 if x_title else 22)
    if legend == "top":
        y0 += 14
    sx = lambda i: x0 + 6 + i / max(n - 1, 1) * (x1 - x0 - 12)
    sy = lambda v, a=lo, b=hi: y1 - (v - a) / (b - a) * (y1 - y0)
    body = []
    for t in _span_ticks(lo, hi):
        body += [_l(x0, sy(t), x1, sy(t), GRID, 0.7), _t(x0 - 5, sy(t), _tk(t), 7.2, MUTED, "end")]
    if lo < 0 < hi:
        body.append(_l(x0, sy(0), x1, sy(0), "#9AA3AF", 0.8))
    if right:
        a, b = y2 or (min(right), max(right))
        rc = _tc(next(s for s in series if s.get("axis") == "right").get("color"))
        for t in _span_ticks(a, b):
            body.append(_t(x1 + 5, sy(t, a, b), _tk(t), 7.2, rc, "start"))
    body.append(_l(x0, y1, x1, y1, AXIS, 1))
    for i, lb in enumerate(x):
        if lb:
            body += [_l(sx(i), y1, sx(i), y1 + 3, AXIS, 0.8), _t(sx(i), y1 + 10, lb, 7, MUTED, "middle")]
    if x_title:
        body.append(_t((x0 + x1) / 2, height - 8, x_title, 6.8, MUTED, "middle", italic=True))
    for e in events:
        ex = sx(e["i"])
        body.append(_l(ex, y0, ex, y1, "#5B6676" if e.get("dashed") else "#8A93A0", 0.8, ' stroke-dasharray="2 2"'))
        if e.get("label"):
            w = tw(e["label"], 7, True) + 6
            body += [_r(ex - w / 2, 2, w, 12, GOLD, 2), _t(ex, 8, e["label"], 7, "#fff", "middle", 700)]
    for s in series:
        a, b = (y2 or (min(right), max(right))) if s.get("axis") == "right" else (lo, hi)
        color, d, pen = _tc(s.get("color")), "", "M"
        pts = []
        for i, v in enumerate(s["values"]):
            if v is None:
                pen = "M" if not s.get("connect") or not pts else pen
                continue
            d += f"{pen}{_f(sx(i))} {_f(sy(v, a, b))} "
            pen = "L"
            pts.append((sx(i), sy(v, a, b), v))
        body.append(f'<path d="{d.strip()}" fill="none" stroke="{color}" stroke-width="{_f(s.get("width", 1.4))}" '
                    f'stroke-linejoin="round"/>')
        if s.get("points"):
            for px, py, v in pts:
                body.append(f'<circle cx="{_f(px)}" cy="{_f(py)}" r="3.2" fill="{color}" stroke="#fff" stroke-width="1"/>')
                if value_labels:
                    body.append(_t(px, py - 9, num(v), 7.4, color, "middle", 700, halo=True))
    first = series[0]
    for nt in notes:
        v = first["values"][nt["i"]]
        if v is None:
            continue
        px, py = sx(nt["i"]), sy(v)
        ty = py + 6 if nt.get("below") else py - 6
        body += [_l(px - 2, py, px - 12, ty, _tc(first.get("color")), 0.7),
                 _t(px - 14, ty, nt["text"], 6.8, _tc(first.get("color")), "end", halo=True, lh=1.15)]
    if legend:
        items = [(s["name"], _tc(s.get("color"))) for s in series]
        if legend == "top":
            lx, ly = x0, y0 - 14
            for nm, color in items:
                body += [_l(lx, ly, lx + 12, ly, color, 2), _t(lx + 15, ly, nm, 6.8, INK)]
                lx += 24 + tw(nm, 6.8)
            return _svg(width, height, body, "Grafik garis")
        ly = y1 - 8 - (len(items) - 1) * 11
        lx = x0 + 10
        bg = max(tw(nm, 7) for nm, _ in items) + 30
        body.append(_r(lx - 4, ly - 7, bg, len(items) * 11 + 3, "#fff", 2, ' fill-opacity="0.85"'))
        for k, (nm, color) in enumerate(items):
            body += [_l(lx, ly + k * 11, lx + 14, ly + k * 11, color, 2), _t(lx + 18, ly + k * 11, nm, 7, INK)]
    return _svg(width, height, body, "Grafik garis")


def topik_bars(bars, width=240, height=170, legend=None, highlight_last=False, signed=False):
    """Vertical bars: bars = [{label, values: [float, ...]}] (one value = one series; several = grouped).
    Value above each bar (below for a negative one); the last bar gold when highlight_last."""
    vals = [v for b in bars for v in b["values"] if v is not None]
    if not vals:
        return _empty(width, height, "Grafik batang")
    k = max(len(b["values"]) for b in bars)
    palette = (NAVY, GOLD, TEAL)
    lo, hi = min(0, min(vals)), max(0, max(vals))
    x0, x1 = 34, width - 6
    y0, y1 = 14 + (14 if legend else 0), height - 18
    pad = (hi - lo) * 0.12
    lo, hi = lo - (pad if lo < 0 else 0), hi + pad
    sy = lambda v: y1 - (v - lo) / (hi - lo) * (y1 - y0)
    body = []
    for t in _span_ticks(lo, hi, 4):
        body += [_l(x0, sy(t), x1, sy(t), GRID, 0.7), _t(x0 - 4, sy(t), _tk(t), 6.8, MUTED, "end")]
    slot = (x1 - x0) / len(bars)
    bw = min(slot * 0.72 / k, 26)
    vs = 6.4 if len(bars) > 7 else 7
    for i, b in enumerate(bars):
        cx = x0 + slot * (i + 0.5)
        for j, v in enumerate(b["values"]):
            if v is None:
                continue
            bx = cx - bw * k / 2 + j * bw
            color = GOLD if (highlight_last and i == len(bars) - 1) else (
                (POS if v >= 0 else NEG) if signed else palette[j % 3])
            top, bot = sorted((sy(v), sy(0)))
            body.append(_r(bx + 0.6, top, bw - 1.2, max(bot - top, 0.6), color, 1))
            lab = snum(v, 0 if isinstance(v, int) else 1) if signed else _tk(v)
            body.append(_t(bx + bw / 2, top - 6 if v >= 0 else bot + 6, lab, vs, INK, "middle", 700))
        body.append(_t(cx, y1 + 9, b["label"], 6.8, MUTED, "middle"))
    body.append(_l(x0, sy(0), x1, sy(0), "#8A93A0", 0.9))
    if legend:
        body += _legend(x0, 7, [(nm, palette[j % 3]) for j, nm in enumerate(legend)], 7)
    return _svg(width, height, body, "Grafik batang")


def topik_hbars(rows, width=320, height=None, x=None, unit=""):
    """Horizontal bars from 0: rows = [{label, value, tone?: strong|light|red, strong?}].
    Negative values red and positive teal unless a tone is given."""
    if not rows:
        return _empty(width, height or 120, "Grafik batang")
    pitch = 17
    lab_w = max(tw(r["label"], 7.4, r.get("strong")) for r in rows) + 10
    vals = [r["value"] for r in rows]
    lo, hi = x or (min(0, min(vals)), max(0, max(vals)))
    x0, x1, top = lab_w, width - 30, 4
    sx = lambda v: x0 + (v - lo) / (hi - lo) * (x1 - x0)
    bottom = top + len(rows) * pitch
    h = height or bottom + 16
    pitch = (h - 20) / len(rows)
    bottom = top + len(rows) * pitch
    body = []
    for t in _span_ticks(lo, hi, 4):
        body += [_l(sx(t), top, sx(t), bottom, GRID, 0.6), _t(sx(t), bottom + 8, _tk(t) + unit, 6.6, MUTED, "middle")]
    tones = {"strong": NAVY, "light": "#9DB1CB", "red": NEG}
    for i, r in enumerate(rows):
        cy = top + i * pitch + pitch / 2
        v = r["value"]
        color = tones.get(r.get("tone")) or (NAVY if r.get("strong") else (POS if v >= 0 else NEG))
        a, b = sorted((sx(0), sx(v)))
        bh = min(pitch * 0.66, 12)
        body += [_t(x0 - 5, cy, r["label"], 7.4, INK, "end", 700 if r.get("strong") else 400),
                 _r(a, cy - bh / 2, max(b - a, 0.6), bh, color, 1)]
        d = 0 if isinstance(v, int) else 2 if unit == "%" else 1  # counts (ints) without decimals
        lab = (snum(v, d) if lo < 0 else num(v, d)) + unit
        body.append(_t(b + 3 if v >= 0 else a - 3, cy, lab, 7, INK, "start" if v >= 0 else "end", 700))
    body.append(_l(sx(0), top, sx(0), bottom, "#2B3A55", 0.9))
    return _svg(width, h, body, "Grafik batang horizontal")


def topik_radial(network, width=720, height=330):
    """Actor map: centre node, groups in sectors around it, one spoke per node. network = {center,
    groups: [{name, color, nodes: [str]}]}. Labels sit outside the ring, legend along the bottom."""
    groups = network.get("groups") or []
    nodes = [(g, nm) for g in groups for nm in g["nodes"]]
    if not nodes:
        return _empty(width, height, "Peta jaringan")
    cx, cy = width / 2, (height - 22) / 2 + 2
    rx, ry = min(width * 0.3, 230), (height - 22) / 2 - 24
    body, n = [], len(nodes) + len(groups)  # one empty slot between groups
    slot, pos = 0, []
    for g in groups:
        for nm in g["nodes"]:
            a = -math.pi / 2 + 2 * math.pi * (slot + 0.5) / n
            pos.append((g, nm, a))
            slot += 1
        slot += 1
    for g, nm, a in pos:
        px, py = cx + rx * math.cos(a), cy + ry * math.sin(a)
        body.append(_l(cx, cy, px, py, _tc(g["color"]), 0.9, ' stroke-opacity="0.45"'))
    for g, nm, a in pos:
        c = _tc(g["color"])
        px, py = cx + rx * math.cos(a), cy + ry * math.sin(a)
        body.append(f'<circle cx="{_f(px)}" cy="{_f(py)}" r="5" fill="{c}" stroke="#fff" stroke-width="1.2"/>')
        ca = math.cos(a)
        anchor = "middle" if abs(ca) < 0.04 else ("start" if ca > 0 else "end")
        lx, ly = px + 9 * (1 if ca > 0.04 else -1 if ca < -0.04 else 0), py + 9 * math.sin(a)
        body.append(_t(lx, ly, nm, 7.2, INK, anchor, halo=True))
    r0 = 34
    body += [f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="{r0}" fill="{NAVY}"/>',
             _t(cx, cy, network.get("center", ""), 8.5, "#fff", "middle", 800)]
    items = [(g["name"], _tc(g["color"])) for g in groups]
    body += _legend((width - _legend_w(items, 7)) / 2, height - 8, items, 7)
    return _svg(width, height, body, "Peta jaringan aktor")


def topik_chart(block, width):
    """Dispatch for the topik `chart` block: kind lines | bars | hbars | radial."""
    k = block["kind"]
    h = block.get("height")
    if k == "lines":
        return topik_lines(block["x"], block["series"], width, h or 220, block.get("y"), block.get("y2"),
                           block.get("events") or (), block.get("notes") or (), block.get("legend", "inside"),
                           block.get("x_title") or "", block.get("value_labels", False))
    if k == "bars":
        return topik_bars(block["bars"], width, h or 170, block.get("legend"), block.get("highlight_last", False),
                          block.get("signed", False))
    if k == "hbars":
        return topik_hbars(block["rows"], width, h, block.get("x"), block.get("unit", ""))
    if k == "radial":
        return topik_radial(block["network"], width, h or 330)
    raise ValueError(f"chart kind tidak dikenal: {k!r}")
