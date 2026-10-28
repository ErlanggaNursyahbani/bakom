"""Third-party images for the PDF reports: tokoh portraits (Wikimedia Commons) and media logos (favicons).

Both live under reports/assets/{tokoh,media}/ with a registry.json that records where every file came
from, so the Sumber page can credit it. The fetchers run by hand (internet needed) and only fill what is
missing; rendering reads the local files and never touches the network.

  python -m bakom_pipeline.reports.assets            # fetch missing portraits and logos

Portraits: only public-domain or Creative Commons files are kept (Commons extmetadata LicenseShortName);
a tokoh without one shows initials. Logos: the outlet's own apple-touch-icon / largest <link rel=icon> /
favicon.ico, or a Commons logo file when the registry names one (`commons`); an icon under MIN_LOGO_PX
shows as a text badge, as in the 20 Okt reference.
"""
import html
import json
import logging
import re
import struct
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlparse

import httpx

from .charts import initials  # noqa: F401  (re-exported for templates/builders: assets.initials)
from .render import data_uri

log = logging.getLogger(__name__)
HERE = Path(__file__).parent / "assets"
TOKOH, MEDIA = HERE / "tokoh", HERE / "media"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
UA = "BakomCOMINT-reports/0.1 (https://github.com/ErlanggaNursyahbani/bakom; report image credits)"
BROWSER_UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/130.0 Safari/537.36")
FREE_LICENSE = re.compile(r"public domain|^pd|^cc0|^cc[ -]by", re.IGNORECASE)
MIN_LOGO_PX = 32


def _load(folder: Path) -> dict:
    return json.loads((folder / "registry.json").read_text(encoding="utf-8"))


def _save(folder: Path, reg: dict) -> None:
    (folder / "registry.json").write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _find(reg: dict, name: str) -> tuple[str, dict] | tuple[None, None]:
    key = name.strip().casefold()
    for k, v in reg.items():
        if key in (k.casefold(), v.get("domain"), *(a.casefold() for a in v.get("aliases", ()))):
            return k, v
    return None, None


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.casefold()).strip("-")


# ---------- tokoh ----------

def tokoh_photo(name: str) -> str | None:
    """Portrait as a data: URI, or None (caller shows initials(name))."""
    _, e = _find(_load(TOKOH), name)
    return data_uri(f"tokoh/{e['local']}") if e and e.get("local") and (TOKOH / e["local"]).exists() else None


def tokoh_credits(names) -> list[dict]:
    """Credit lines for the portraits shown: [{name, file, license, author, source}] in `names` order."""
    reg, out = _load(TOKOH), []
    for n in names:
        k, e = _find(reg, n)
        if e and e.get("local") and (TOKOH / e["local"]).exists() and k not in (c["name"] for c in out):
            out.append({"name": k, **{f: e.get(f) for f in ("file", "license", "author", "source")}})
    return out


def _strip_html(s: str) -> str:
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or ""))).strip()


def _commons(http: httpx.Client, title: str, folder: Path, stem: str, e: dict) -> bool:
    """Save a 200 px Commons thumbnail of File:`title` as folder/stem.<ext> and record its credit in `e`.
    False (and nothing saved) when the file is not public domain / CC or the request fails."""
    try:
        r = http.get(COMMONS_API, params={"action": "query", "format": "json", "titles": f"File:{title}",
                                          "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 200})
        r.raise_for_status()
        info = next(iter(r.json()["query"]["pages"].values()))["imageinfo"][0]
        meta = info.get("extmetadata", {})
        lic = _strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        if not FREE_LICENSE.search(lic):
            log.warning("%s: license %r is not public domain/CC, skipped", title, lic)
            return False
        url = info.get("thumburl") or info["url"]
        img = http.get(url)
        img.raise_for_status()
    except (httpx.HTTPError, KeyError, IndexError, StopIteration) as err:
        log.warning("%s: %s", title, err)
        return False
    local = stem + Path(urlparse(url).path).suffix.lower()
    (folder / local).write_bytes(img.content)
    e.update(local=local, license=lic, source=info["descriptionurl"],
             author=_strip_html(meta.get("Artist", {}).get("value", "")) or e.get("author"))
    log.info("%s -> %s (%s)", title, local, lic)
    return True


def fetch_tokoh(force: bool = False) -> dict:
    """Download a 200 px thumbnail for every registry entry with a Commons `file` and no local copy."""
    reg = _load(TOKOH)
    with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as http:
        for name, e in reg.items():
            if (e.get("file") and (force or not (e.get("local") and (TOKOH / e["local"]).exists()))
                    and not _commons(http, e["file"], TOKOH, _slug(name), e)):
                e["local"] = None
    _save(TOKOH, reg)
    return reg


# ---------- media logos ----------

def media_logo(name: str) -> str | None:
    """Outlet icon (by name, alias or domain) as a data: URI, or None (caller shows a text badge)."""
    _, e = _find(_load(MEDIA), name)
    return data_uri(f"media/{e['local']}") if e and e.get("local") and (MEDIA / e["local"]).exists() else None


def media_credits(names) -> list[dict]:
    """Logos taken from Wikimedia Commons among `names` (favicons need no credit line): [{name, license, author, source}]."""
    reg, out = _load(MEDIA), []
    for n in names:
        k, e = _find(reg, n)
        if e and e.get("license") and e.get("local") and k not in (c["name"] for c in out):
            out.append({"name": k, **{f: e.get(f) for f in ("license", "author", "source")}})
    return out


def _icon_px(data: bytes) -> int | None:
    """Largest side of a PNG/ICO/JPEG icon; None when unknown (SVG and other formats are accepted as-is)."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return max(struct.unpack(">II", data[16:24]))
    if data[:4] == b"\x00\x00\x01\x00":
        n = struct.unpack("<H", data[4:6])[0]
        return max((data[6 + 16 * i] or 256) for i in range(n)) if n else 0
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xC3:
                return max(struct.unpack(">HH", data[i + 5:i + 9]))
            i += 2 + length
    return None


def _icon_candidates(page: str, base: str) -> list[str]:
    """apple-touch-icon first, then <link rel=icon> by declared size (largest first), then /favicon.ico."""
    found = []
    for tag in re.findall(r"<link\b[^>]*>", page, re.IGNORECASE):
        rel = re.search(r'rel\s*=\s*["\']?([^"\'>]+)', tag, re.IGNORECASE)
        href = re.search(r'href\s*=\s*["\']?([^"\'\s>]+)', tag, re.IGNORECASE)
        if not rel or not href or "icon" not in rel.group(1).lower() or "mask-icon" in rel.group(1).lower():
            continue
        sizes = [int(n) for n in re.findall(r"(\d+)x\d+", tag)]
        rank = (0 if "apple" in rel.group(1).lower() else 1, -(max(sizes) if sizes else 0))
        found.append((rank, urljoin(base, href.group(1).replace("&amp;", "&"))))
    return [u for _, u in sorted(found)] + [urljoin(base, "/favicon.ico")]


def fetch_media(force: bool = False) -> dict:
    """Download the site icon of every registry outlet that has no local copy yet."""
    reg = _load(MEDIA)
    with httpx.Client(headers={"User-Agent": BROWSER_UA}, timeout=20, follow_redirects=True) as http:
        for name, e in reg.items():
            if e.get("local") and (MEDIA / e["local"]).exists() and not force:
                continue
            e.update(local=None, fetched=date.today().isoformat())
            if e.get("commons"):  # outlets whose favicon is too small: a logo file on Commons, as in the reference
                with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as commons:
                    _commons(commons, e["commons"], MEDIA, _slug(e["domain"]), e)
                continue
            try:
                home = http.get(f"https://{e['domain']}/")
                urls = _icon_candidates(home.text, str(home.url))
            except httpx.HTTPError as err:
                log.warning("media %s: %s", name, err)
                urls = [f"https://{e['domain']}/favicon.ico"]
            for url in urls:
                try:
                    r = http.get(url)
                    r.raise_for_status()
                except httpx.HTTPError:
                    continue
                ctype = r.headers.get("content-type", "").split(";")[0].strip()
                if not ctype.startswith("image/") and not url.endswith(".ico"):
                    continue
                try:
                    px = _icon_px(r.content)
                except (struct.error, IndexError):  # truncated or malformed icon
                    continue
                if px is not None and px < MIN_LOGO_PX:
                    continue
                ext = {"image/svg+xml": ".svg", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp",
                       "image/gif": ".gif"}.get(ctype, ".ico")
                local = _slug(e["domain"]) + ext
                (MEDIA / local).write_bytes(r.content)
                e.update(local=local, source=url)
                log.info("media %s: %s (%s px)", name, local, px)
                break
            else:
                log.warning("media %s: no icon of %s px or more, shown as a text badge", name, MIN_LOGO_PX)
    _save(MEDIA, reg)
    return reg


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    fetch_tokoh()
    fetch_media()
