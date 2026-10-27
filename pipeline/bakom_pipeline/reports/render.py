"""Report data (JSON, docs/plans/2026-10-23-laporan-harian-otomatis.md) -> self-contained HTML -> A4 PDF.
Each item of data['pages'] is exactly one page rendered by templates/pages/<type>.html.j2 (A4 portrait) or, for a
kind with a "dir", templates/<dir>pages/<type>.html.j2 under its own base (daily_lite: A4 landscape); the cover is page 1."""
import base64
import logging
import mimetypes
import re
from datetime import date as Date
from functools import cache
from pathlib import Path

import jinja2
from markupsafe import Markup, escape

log = logging.getLogger(__name__)
HERE = Path(__file__).parent
ASSETS = HERE / "assets"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
# Per kind: file name prefix, accent (rules, bars) and footer ({n} page, {total} pages, {date} = 20.10.2026).
REPORTS = {
    "daily": {"file": "Daily_Brief", "accent": "gold",
              "footer": "BAKOM RI - Kedeputian I - Daily Brief - Halaman {n}"},
    "media": {"file": "Media_Summary", "accent": "gold",
              "footer": "BAKOM RI - Kedeputian I - Media Summary - Halaman {n} dari {total}"},
    "mbg": {"file": "Media_Summary_MBG", "accent": "teal",
            "footer": "BAKOM RI · Media Summary MBG/BGN - {date} · Halaman {n} dari {total}"},
    # 26 Okt 2026 Media Summary v2: the same A4 portrait frame and page types as "media", with PRS and MAS.
    "media_v2": {"file": "Media_Summary", "accent": "gold",
                 "footer": "BAKOM RI - Kedeputian I - Media Summary - Halaman {n} dari {total}"},
    # 26 Okt 2026 reference: A4 landscape, own frame and page types under templates/lite/.
    # 26 Okt 2026 "Peta Pernyataan Pejabat <isu>": 16:9 slides under templates/pejabat/; file name carries the issue.
    "pejabat": {"file": "Peta_Pernyataan_Pejabat", "accent": "gold", "dir": "pejabat/",
                "footer": "Terbatas - Halaman {n} dari {total}"},
    "daily_lite": {"file": "Daily_Brief", "suffix": "_Lite", "accent": "gold", "dir": "lite/",
                   "footer": "BAKOM RI · Kedeputian I · Daily Brief Lite · Halaman {n}"},
    # Custom-topic policy analysis (STRAT4POLICY samples, under the Bakom brand): A4 portrait, block-based
    # pages under templates/topik/; the cover is data.pages[0], not a separate page.
    "topik": {"file": "Analisis_Topik", "accent": "gold", "dir": "topik/", "cover_in_pages": True,
              "footer": "Halaman {n} dari {total}"},
}


def as_date(d: str | Date) -> Date:
    return d if isinstance(d, Date) else Date.fromisoformat(d)


def filename(kind: str, d: str | Date, issue: str | None = None) -> str:
    """Daily_Brief_Bakom_20Okt2026.pdf, Media_Summary_Bakom_..., Media_Summary_MBG_Bakom_..., Daily_Brief_Bakom_26Okt2026_Lite.pdf"""
    d, r = as_date(d), REPORTS[kind]
    if kind == "pejabat":  # Peta_Pernyataan_Pejabat_Karhutla_26Okt2026.pdf: no "Bakom", the issue instead (as the reference)
        return f"{r['file']}_{(issue or 'Isu').title().replace(' ', '')}_{d.day}{MONTHS[d.month - 1]}{d.year}.pdf"
    return f"{r['file']}_Bakom_{d.day}{MONTHS[d.month - 1]}{d.year}{r.get('suffix', '')}.pdf"


@cache
def data_uri(path: str) -> str:
    """assets/<path> as a data: URI (fonts, seal, icons, cover, tokoh/, media/)."""
    p = ASSETS / path
    mime = mimetypes.guess_type(p.name)[0] or ("font/ttf" if p.suffix == ".ttf" else "application/octet-stream")
    return f"data:{mime};base64,{base64.b64encode(p.read_bytes()).decode()}"


def icon(name: str) -> str:
    return data_uri(f"icons/{name}.svg")


_RICH = [(re.compile(r"\*\*(.+?)\*\*"), r"<b>\1</b>"), (re.compile(r"(?<![*\w])\*(?!\s)(.+?)\*(?!\w)"), r"<i>\1</i>"),
         (re.compile(r"\^([\d,\s]+)\^"), r'<sup class="ref">\1</sup>')]


def rich(s) -> Markup:
    """Escaped text with **bold**, *italic* and ^1,2^ source numbers (Analisis Topik blocks)."""
    out = str(escape(s))
    for rx, rep in _RICH:
        out = rx.sub(rep, out)
    # Safe: the input was escaped above; only the fixed <b>/<i>/<sup>/<br> tags are added.
    return Markup(out.replace("\n", "<br>"))  # nosemgrep: python.flask.security.xss.audit.explicit-unescape-with-markup.explicit-unescape-with-markup


@cache
def env() -> jinja2.Environment:
    # Not a Flask app; autoescape=True is set here.
    e = jinja2.Environment(loader=jinja2.FileSystemLoader(HERE / "templates"), autoescape=True,  # nosemgrep: python.flask.security.xss.audit.direct-use-of-jinja2.direct-use-of-jinja2
                           undefined=jinja2.StrictUndefined, trim_blocks=True, lstrip_blocks=True)
    e.globals.update(asset=data_uri, icon=icon)
    e.filters["rich"] = rich
    try:  # CHARTS agent's module; the reports render without it, only chart.* calls fail
        from . import charts
        e.globals["chart"] = charts
    except ImportError:
        pass
    # Portraits and outlet logos (assets.py): the templates fall back to initials when this is missing,
    # which is how every portrait went missing until it was registered here.
    from . import assets
    e.globals["assets"] = assets
    return e


def render_html(kind: str, data: dict) -> str:
    e = env()
    report = REPORTS[kind]
    pages = report.get("dir", "") + "pages"
    for i, page in enumerate(data["pages"], 1 if report.get("cover_in_pages") else 2):
        try:
            e.get_template(f"{pages}/{page['type']}.html.j2")
        except jinja2.TemplateNotFound:
            raise ValueError(f"halaman {i} ({page['type']!r}): template {pages}/{page['type']}.html.j2 tidak ada") from None
    if isinstance(data.get("classification"), dict):  # fixture form {title, sub}; the sub line is fixed text
        data = {**data, "classification": data["classification"]["title"]}
    # A dict footer (fixture transcription detail) is ignored: the per-report format string drives all three footers.
    custom = data.get("footer")
    footer = (custom if isinstance(custom, str) else report["footer"]).replace("{date}", as_date(data["date"]).strftime("%d.%m.%Y"))
    return e.get_template(report.get("dir", "") + "base.html.j2").render(
        kind=kind, data=data, accent=data.get("accent") or report["accent"], footer=footer,
        total=len(data["pages"]) + (0 if report.get("cover_in_pages") else 1))


# Page numbers whose content area overflows (it is clipped: one data page = one A4 page).
OVERFLOW_JS = """[...document.querySelectorAll('.page')].flatMap((p, i) => {
  const c = p.querySelector('.content'); return c && c.scrollHeight > c.clientHeight + 1 ? [i + 1] : []; })"""


def html_to_pdf(html: str, out_path: str | Path) -> Path:
    """System Chrome (no Playwright browser download), A4, margin 0: the pages draw their own header and footer."""
    from playwright.sync_api import sync_playwright

    out = Path(out_path)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        try:
            page = browser.new_page()
            page.set_content(html, wait_until="load")
            page.evaluate("document.fonts.ready.then(() => true)")
            if clipped := page.evaluate(OVERFLOW_JS):
                log.warning("isi halaman %s terpotong (melebihi satu halaman A4)", ", ".join(map(str, clipped)))
            page.pdf(path=str(out), format="A4", print_background=True, prefer_css_page_size=True,
                     margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
        finally:
            browser.close()
    return out
