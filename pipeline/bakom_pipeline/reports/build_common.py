"""DB reads and the arithmetic shared by build_daily.py and build_media.py.

Every number in a report comes from here: sentiment counts (articles.sentiment from Jev), Score Narasi Positif
(% positif - % negatif), Viral Meter / tier / level (issue_snapshots, thresholds of score.py), outlet, tokoh,
institution and province mentions (text match on title + snippet), social posts (counts, likes, views).
Social posts carry no sentiment label yet, so social sentiment is reported as pending, never estimated.
"""
import re
from collections import Counter
from datetime import date, datetime, time, timedelta
from urllib.parse import urlparse

import psycopg

from ..config import WIB
from ..score import DEFAULT_CFG, level_of, tier_of

PENDING = "Sumber belum terhubung"
DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]
MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
SENT = {"positif": "pos", "netral": "neu", "negatif": "neg"}
TIER = {"red": "tinggi", "gold": "sedang", "grey": "rendah"}
PUBLIC_MEDIA = {"antara", "antara english", "rri", "tvri", "infopublik"}
STOPWORDS = {"yang", "dan", "di", "ke", "dari", "untuk", "dengan", "pada", "ini", "itu", "dalam", "akan", "tidak",
             "oleh", "juga", "sebagai", "ada", "karena", "atau", "bisa", "jadi", "telah", "sudah", "lebih", "soal",
             "usai", "saat", "hingga", "para", "kata", "bagi", "agar", "masih", "baru", "bakal", "buat", "jelang",
             "the", "of", "to", "in", "a", "and", "for", "on", "is", "at", "as", "by", "with", "from", "be", "an",
             "are", "its", "after", "over", "says", "said", "new", "he", "it", "that", "this", "was", "will", "rp",
             "hari", "jam"}
# Province = its own names and capital (web/src/lib/geo/gazetteer.ts has the full city list for the map).
PROVINCES = {
    "Aceh": ["Aceh", "Banda Aceh"], "Sumatera Utara": ["Sumatera Utara", "Sumut", "Medan"],
    "Sumatera Barat": ["Sumatera Barat", "Sumbar", "Padang"], "Riau": ["Riau", "Pekanbaru"],
    "Kepulauan Riau": ["Kepulauan Riau", "Kepri", "Batam"], "Jambi": ["Jambi"],
    "Sumatera Selatan": ["Sumatera Selatan", "Sumsel", "Palembang"],
    "Bangka Belitung": ["Bangka Belitung", "Babel", "Pangkalpinang"], "Bengkulu": ["Bengkulu"],
    "Lampung": ["Lampung"], "DKI Jakarta": ["DKI Jakarta", "Jakarta"],
    "Jawa Barat": ["Jawa Barat", "Jabar", "Bandung", "Bogor", "Bekasi", "Depok", "Sukabumi", "Cirebon"],
    "Banten": ["Banten", "Tangerang", "Serang", "Cilegon"],
    "Jawa Tengah": ["Jawa Tengah", "Jateng", "Semarang", "Solo", "Surakarta"],
    "DI Yogyakarta": ["Yogyakarta", "DIY", "Jogja", "Sleman", "Bantul"],
    "Jawa Timur": ["Jawa Timur", "Jatim", "Surabaya", "Malang"], "Bali": ["Bali", "Denpasar"],
    "Nusa Tenggara Barat": ["Nusa Tenggara Barat", "NTB", "Mataram", "Lombok"],
    "Nusa Tenggara Timur": ["Nusa Tenggara Timur", "NTT", "Kupang"],
    "Kalimantan Barat": ["Kalimantan Barat", "Kalbar", "Pontianak"],
    "Kalimantan Tengah": ["Kalimantan Tengah", "Kalteng", "Palangka Raya", "Palangkaraya"],
    "Kalimantan Selatan": ["Kalimantan Selatan", "Kalsel", "Banjarmasin"],
    "Kalimantan Timur": ["Kalimantan Timur", "Kaltim", "Samarinda", "Balikpapan"],
    "Kalimantan Utara": ["Kalimantan Utara", "Kaltara", "Tarakan"],
    "Sulawesi Utara": ["Sulawesi Utara", "Sulut", "Manado"], "Gorontalo": ["Gorontalo"],
    "Sulawesi Tengah": ["Sulawesi Tengah", "Sulteng", "Palu"], "Sulawesi Barat": ["Sulawesi Barat", "Sulbar", "Mamuju"],
    "Sulawesi Selatan": ["Sulawesi Selatan", "Sulsel", "Makassar"],
    "Sulawesi Tenggara": ["Sulawesi Tenggara", "Sultra", "Kendari", "Konawe"], "Maluku": ["Maluku", "Ambon"],
    "Maluku Utara": ["Maluku Utara", "Malut", "Ternate"], "Papua Barat": ["Papua Barat", "Manokwari", "Sorong"],
    "Papua": ["Papua", "Jayapura", "Merauke"],
}


def _words(names: list[str], titles: list[str] = ()) -> re.Pattern:
    """Whole-word, case-sensitive match of names; titles (aliases()) also must not follow "Wakil", "mantan", "Plt"…
    nor precede a foreign country ("Menlu Malaysia"), see ALIAS_PRE / ALIAS_POST."""
    esc = lambda n: r"\s+".join(map(re.escape, n.split()))
    alts = sorted([(esc(n), esc(n)) for n in names] + [(esc(a), ALIAS_PRE + esc(a) + ALIAS_POST) for a in titles],
                  key=lambda x: len(x[0]), reverse=True)
    return re.compile(r"(?<!\w)(?:" + "|".join(dict.fromkeys(x for _, x in alts)) + r")(?!\w)")


_PROV = {p: _words(names) for p, names in PROVINCES.items()}

# Titles officials are named by in headlines ("Mendagri: ...", "Menkes minta ..."): officials.position (each " / "
# part) plus these standard abbreviations / long forms of it. Gubernur, Wakil Gubernur, Bupati, Wakil Bupati get the
# province's short names from REGION. A title is an alias only for the current holder, see aliases().
TITLES = {
    "Menteri Dalam Negeri": ["Mendagri"], "Menteri Kesehatan": ["Menkes"], "Wakil Menteri Kesehatan": ["Wamenkes"],
    "Menteri Keuangan": ["Menkeu"], "Menteri Kehutanan": ["Menhut"], "Menteri Pertanian": ["Mentan"],
    "Menteri Luar Negeri": ["Menlu"], "Menteri Sekretaris Negara": ["Mensesneg"], "Sekretaris Kabinet": ["Seskab"],
    "Menteri ATR/BPN": ["Menteri ATR"], "Menteri LH": ["Menteri Lingkungan Hidup", "Men LH", "MenLH"],
    "Wakil Menteri LH": ["Wamen LH", "Wakil Menteri Lingkungan Hidup"],
    "Kepala BPLH": ["Kepala Badan Pengendalian Lingkungan Hidup"],
    "Menteri PPPA": ["Men PPPA", "MenPPPA", "Menteri Pemberdayaan Perempuan dan Perlindungan Anak"],
    "Mendikdasmen": ["Menteri Pendidikan Dasar dan Menengah"], "Menpora": ["Menteri Pemuda dan Olahraga"],
    "Menteri Investasi & Hilirisasi": ["Menteri Investasi dan Hilirisasi"],
    "Wakil Menteri Komunikasi dan Digital": ["Wamenkomdigi", "Wamen Komdigi"],
    "Menko Pangan": ["Menteri Koordinator Bidang Pangan"], "Wakil Menko Pangan": ["Wamenko Pangan"],
    "Menko Polkam": ["Menkopolkam"], "Menko Kumham Imipas": ["Menko Kumham"],
    "Kapolri": ["Kepala Polri"], "Kadiv Humas Polri": ["Kepala Divisi Humas Polri"],
    "Kepala Badan Gizi Nasional": ["Kepala BGN"], "Kepala BNPB": ["Kepala Badan Nasional Penanggulangan Bencana"],
    "Kepala Bakom": ["Kepala Badan Komunikasi Pemerintah"], "Ketua DPR RI": ["Ketua DPR"],
    "Juru Bicara KPK": ["Jubir KPK"], "Juru Bicara Kemenkes": ["Jubir Kemenkes"], "Juru Bicara Kemlu": ["Jubir Kemlu"],
    "Menteri Komdigi": ["Menkomdigi", "Menteri Komunikasi dan Digital"], "Menteri Hukum": ["Menkum"],
    "Menteri Sosial": ["Mensos"], "Menko PM": ["Menteri Koordinator Bidang Pemberdayaan Masyarakat"],
    "Menko IPK": ["Menteri Koordinator Bidang Infrastruktur dan Pembangunan Kewilayahan"],
}
# Names headlines use for an official instead of the full name (officials.slug -> names); matched like the full name
NICKNAMES = {"agus-harimurti-yudhoyono": ["AHY"], "muhaimin-iskandar": ["Cak Imin"], "saifullah-yusuf": ["Gus Ipul"],
             "dedi-mulyadi": ["KDM"]}
REGION = {"Sumatera Utara": ["Sumut"], "Sumatera Barat": ["Sumbar"], "Sumatera Selatan": ["Sumsel"],
          "Kepulauan Riau": ["Kepri"], "Bangka Belitung": ["Babel"], "DKI Jakarta": ["DKI", "Jakarta"],
          "Jawa Barat": ["Jabar"], "Jawa Tengah": ["Jateng"], "Jawa Timur": ["Jatim"], "DI Yogyakarta": ["DIY"],
          "Nusa Tenggara Barat": ["NTB"], "Nusa Tenggara Timur": ["NTT"], "Kalimantan Barat": ["Kalbar"],
          "Kalimantan Tengah": ["Kalteng"], "Kalimantan Selatan": ["Kalsel"], "Kalimantan Timur": ["Kaltim"],
          "Kalimantan Utara": ["Kaltara"], "Sulawesi Utara": ["Sulut"], "Sulawesi Tengah": ["Sulteng"],
          "Sulawesi Barat": ["Sulbar"], "Sulawesi Selatan": ["Sulsel"], "Sulawesi Tenggara": ["Sultra"],
          "Maluku Utara": ["Malut"]}
REGIONAL = {"Gubernur": ["Gubernur"], "Wakil Gubernur": ["Wakil Gubernur", "Wagub"], "Bupati": ["Bupati"],
            "Wakil Bupati": ["Wakil Bupati", "Wabup"]}
# a title names someone else after these ("Wakil Menko Pangan", "mantan Kapolri", "Plt Kepala BNPB", "Ajudan Gubernur
# Kaltim", "Stafsus Wapres") or before a foreign country or an ordinal ("Menlu Malaysia", "Presiden RI ke-7"); fixed
# strings, so build_media_v2.variants() can strip them again
ALIAS_PREFIXES = [w for x in ("Wakil", "Mantan", "Eks", "Plt", "Plh", "Calon", "Ajudan", "Staf", "Stafsus", "Khusus",
                              "Jubir", "Bicara", "Istri") for w in (x, x.lower())]
ALIAS_PRE = "".join(rf"(?<!{w}\s)" for w in ALIAS_PREFIXES)
ALIAS_POST = (r"(?!\s+(?:(?:Malaysia|Singapura|Singapore|AS|Amerika|China|Tiongkok|Jepang|Korea|Australia|Rusia|"
              r"Inggris|India|Arab|Thailand|Vietnam|Filipina|Brunei|Timor|Iran|Israel|Ukraina|Prancis|Jerman|"
              r"Belanda|Turki|Mesir|Palestina)(?!\w)|ke-?\s?\d))")
_FORMER = re.compile(r"^(?:eks|mantan)\s|\d{4}|ke-\d", re.IGNORECASE)
# roles several people hold at once ("Wakil Ketua Komisi IX DPR RI" is also Charles Honoris), and the heads of state,
# who are always named and whose title is used generically ("belum pernah jadi Presiden RI")
_PLURAL = ("Anggota", "Wakil Ketua", "Deputi", "Prakirawan")
_NAMED = {"Presiden RI", "Wakil Presiden RI"}


def aliases(position: str | None, group: str | None = None) -> list[str]:
    """The titles an official is named by: each " / " part of the position and its TITLES / REGION forms. None for
    a former holder ("eks", "mantan", a year, "ke-7"), a qualified position ("(sebagaimana diberitakan)", "(PKS)"),
    _PLURAL roles, _NAMED heads of state, foreign and non-government people. Titles two officials share are dropped
    by officials()."""
    pos = (position or "").strip()
    if not pos or "(" in pos or _FORMER.search(pos) or group in ("negara_lain", "non_pemerintah"):
        return []
    out = []
    for part in (p.strip() for p in pos.split(" / ")):
        if part.startswith(_PLURAL) or part in _NAMED or len(part.split()) < 2 and part not in TITLES:
            continue
        out += [part, *TITLES.get(part, [])]
        m = re.fullmatch(r"(Wakil Gubernur|Gubernur|Wakil Bupati|Bupati) (.+)", part)
        if m:
            out += [f"{t} {r}" for t in REGIONAL[m[1]] for r in [m[2], *REGION.get(m[2], [])]]
    return list(dict.fromkeys(out))


# ---------------------------------------------------------------------------- dates and labels

def as_day(d: str | date) -> date:
    return d if isinstance(d, date) else date.fromisoformat(d)


def edition_end(day: date) -> datetime:
    """Edition D closes at D 07:00 WIB (score.py)."""
    return datetime.combine(day, time(7), WIB)


def date_label(day: date) -> str:
    return f"{DAYS[day.weekday()]}, {day.day} {MONTHS[day.month - 1]} {day.year}"


def short(day: date) -> str:
    return f"{day.day} {MON[day.month - 1]}"


def span(a: date, b: date) -> str:
    """'13–20 Okt' or '28 Sep–4 Okt'."""
    return f"{a.day}–{short(b)}" if a.month == b.month else f"{short(a)}–{short(b)}"


def as_of_label(t: datetime) -> str:
    t = t.astimezone(WIB)
    return f"{t.day} {MON[t.month - 1]} {t.year}, {t:%H.%M} WIB"


def as_of(con: psycopg.Connection, day: date) -> datetime:
    row = con.execute("select as_of from editions where date = %s", (day,)).fetchone()
    return min(row["as_of"], edition_end(day)) if row and row["as_of"] else edition_end(day)


def fmt(x: float, d: int = 1) -> str:
    """Indonesian number: 4.406 / 91,9."""
    return f"{x:,.{d}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def signed(v: float) -> str:
    """+14 / −3 / 0; a float keeps one decimal (+7,8 / −0,5 / ±0,0: MAS and PRS of the Laporan v2)."""
    if isinstance(v, float):
        return "±0,0" if round(v, 1) == 0 else ("+" if v > 0 else "−") + fmt(abs(v))
    return f"+{v}" if v > 0 else f"−{-v}" if v < 0 else "0"


# ---------------------------------------------------------------------------- reads

def articles(con: psycopg.Connection, start: datetime, end: datetime) -> list[dict]:
    """Articles published in (start, end], one per (title, outlet), with the fields every page needs."""
    return con.execute(
        """select distinct on (lower(title), lower(coalesce(outlet, ''))) id, title, url, outlet, published_at,
                  coalesce(snippet, '') as snippet, lang, sentiment, stance, issue_key, source,
                  (provenance->'label'->>'about_government')::float as about_gov
           from articles where published_at > %s and published_at <= %s and title is not null
           order by lower(title), lower(coalesce(outlet, '')), published_at, id""",
        (start, end)).fetchall()


def social(con: psycopg.Connection, start: datetime, end: datetime) -> list[dict]:
    """Public posts of the window; text without emoji or control characters (the reference quotes "teks asli
    (tanpa emoji)")."""
    return [{**p, "text": clean(p["text"])} for p in con.execute(
        """select platform, url, text, author_handle, published_at, coalesce(likes, 0) as likes,
                  coalesce(comments, 0) as comments, coalesce(shares, 0) as shares, coalesce(views, 0) as views,
                  issue_key, hashtags
           from social_posts where published_at > %s and published_at <= %s""", (start, end))]


def issues(con: psycopg.Connection) -> dict[str, dict]:
    return {r["key"]: r for r in con.execute(
        "select key, name, coalesce(short_name, name) as short, kind, responsible_kl from issues where active")}


def snapshots(con: psycopg.Connection, day: date) -> list[dict]:
    """Issue snapshots of the edition, VM desc, with tier (tinggi/sedang/rendah) and level (Siaga/Waspada/None)
    from the score.py thresholds: Siaga when VM > 72 and kontra >= 60%, or VM >= 60 and kontra >= 50%."""
    out = []
    for r in con.execute("""select issue_key, vm, vm_prev, kontra_pct, pro_pct, online_share, provenance
                            from issue_snapshots where edition_date = %s and vm is not null
                            order by vm desc, issue_key""", (day,)):
        vm = float(r["vm"])
        kontra = float(r["kontra_pct"]) if r["kontra_pct"] is not None else None
        lvl = level_of(vm, kontra, DEFAULT_CFG)
        out.append({"key": r["issue_key"], "vm": vm, "vm_prev": float(r["vm_prev"]) if r["vm_prev"] else None,
                    "tier": TIER[tier_of(vm, DEFAULT_CFG)], "level": lvl.capitalize() if lvl else None,
                    "kontra": kontra, "pro": float(r["pro_pct"]) if r["pro_pct"] is not None else None,
                    "articles": (r["provenance"] or {}).get("articles"),
                    "outlets": (r["provenance"] or {}).get("outlets")})
    return out


def officials(con: psycopg.Connection) -> list[dict]:
    """Officials with the names they are matched by: the full name, plus the first name when no other
    official starts with it and the last name when no other official uses it at all (so "Prabowo" finds
    Prabowo Subianto, not Angga Raka Prabowo; "Sudaryono" the Kepala BGN), plus the titles of aliases() that no other
    official has ("Mendagri", "Kepala BNPB"; also listed as "titles"). "blank" = a full name with any title before it, which mentions() blanks
    so "Kepala BNPB Suharyanto" (the former head) does not count for the current one."""
    rows = con.execute('select slug, name, position, institution_abbr, "group" from officials').fetchall()
    clean = {r["slug"]: re.sub(r"^((Kombes|Irjen|Brigjen|AKBP|Pol\.?|TNI|K\.)\s+)+", "", r["name"]).split()
             for r in rows}
    firsts = Counter(p[0] for p in clean.values())
    lasts = Counter(p[-1] for p in clean.values() if len(p) > 1)
    titles = {r["slug"]: aliases(r["position"], r.get("group")) for r in rows}
    shared = Counter(t for ts in titles.values() for t in ts)
    every = "|".join(r"\s+".join(map(re.escape, t.split()))
                     for t in sorted({t for ts in titles.values() for t in ts}, key=len, reverse=True))
    out = []
    for r in rows:
        parts = clean[r["slug"]]
        short = [parts[0]] if firsts[parts[0]] == 1 else []
        if len(parts) > 1 and lasts[parts[-1]] == 1 and parts[-1] not in firsts:
            short.append(parts[-1])
        names = {r["name"], " ".join(parts), *NICKNAMES.get(r["slug"], [])} | {p for p in short if len(p) >= 5}
        full = _words([r["name"], " ".join(parts)])
        blank = re.compile(rf"(?<!\w)(?:(?:{every})\s+)?{full.pattern}") if every else full
        own = [t for t in titles[r["slug"]] if shared[t] == 1]
        out.append({**r, "full": full, "blank": blank, "titles": own, "pattern": _words(sorted(names), own)})
    return out


def institutions(con: psycopg.Connection) -> list[dict]:
    rows = con.execute("select abbr, name from institutions").fetchall()
    return [{**r, "pattern": _words([r["abbr"], r["name"]])} for r in rows]


# ---------------------------------------------------------------------------- text

_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0E\uFE0F\u200D\u20E3\U000E0000-\U000E007F]")


def clean(s: str | None) -> str:
    """No emoji, no control/format characters, single spaces."""
    s = "".join(ch if ch.isprintable() else " " for ch in _EMOJI.sub("", s or ""))
    return re.sub(r"\s+", " ", s).strip()


def clip(s: str | None, n: int) -> str:
    """clean(s) cut to at most n characters at a word boundary, with "…" when cut."""
    s = clean(s)
    if len(s) <= n:
        return s
    head = s[:n - 1]
    head = head.rsplit(" ", 1)[0] if " " in head else head
    return head.rstrip(" ,;:.-–—“\"(") + "…"


def sources(groups: list[tuple[str, list[dict], list[dict]]], n: int = 8, n_posts: int = 3) -> list[dict]:
    """Grounding for writer.py, per issue/cluster (label, articles, posts): the top articles as title, outlet and
    snippet, and the most-liked posts. The narrative may only state what these and the report data say."""
    return [{"isu": label,
             "berita": [{"judul": a["title"], "media": a["outlet"], "cuplikan": clip(a["snippet"], 280)}
                        for a in top_articles(rows, n)],
             "unggahan": [{"teks": clip(p["text"], 220), "platform": p["platform"], "suka": p["likes"],
                           "tayangan": p["views"]} for p in sorted(posts, key=lambda p: -p["likes"])[:n_posts]]}
            for label, rows, posts in groups if rows or posts]


def grounding(rows: list[dict], n: int = 6, near: str | None = None) -> list[dict]:
    """Item-level grounding for writer.py, stored as "_ctx" on a card/row/event dict: the articles behind that one item
    (title, outlet, WIB date, snippet), so its text can be written from several articles. writer.py pops every "_ctx"
    before the report is rendered or stored. near = a title: articles sharing most of its words come first (the same
    story told by other outlets)."""
    ranked = top_articles(rows, len(rows))
    if near:
        words = set(re.findall(r"\w{4,}", near.lower()))
        ranked.sort(key=lambda a: -len(words & set(re.findall(r"\w{4,}", a["title"].lower()))))
    seen, out = set(), []
    for a in ranked:
        if a["title"] in seen:
            continue
        seen.add(a["title"])
        out.append({"judul": a["title"], "media": a["outlet"], "tanggal": short(a["published_at"].astimezone(WIB).date()),
                    "cuplikan": clip(a["snippet"], 240)})
        if len(out) == n:
            break
    return out


# ---------------------------------------------------------------------------- arithmetic

def text(a: dict) -> str:
    return f"{a['title']} {a.get('snippet') or ''}"


def counts(rows: list[dict]) -> dict:
    """{pos, neu, neg, n (all), labelled} from articles.sentiment."""
    c = Counter(SENT.get(r.get("sentiment") or "", "") for r in rows)
    return {"pos": c["pos"], "neu": c["neu"], "neg": c["neg"], "n": len(rows), "labelled": c["pos"] + c["neu"] + c["neg"]}


def shares(c: dict) -> dict:
    """Percent of labelled, 1 decimal; zeros when nothing is labelled."""
    t = c["labelled"]
    return {k: round(100 * c[k] / t, 1) if t else 0.0 for k in ("pos", "neu", "neg")}


def score(c: dict) -> int | None:
    """Score Narasi Positif = % positif - % negatif (integer), None without labelled articles."""
    return round(100 * (c["pos"] - c["neg"]) / c["labelled"]) if c["labelled"] else None


def sentiment_label(c: dict) -> str:
    s = score(c)
    if s is None:
        return "Netral"
    return "Positif" if s > 20 else "Negatif" if s < -10 else "Campuran" if c["pos"] and c["neg"] else "Netral"


def pct(part: float, whole: float) -> float:
    return round(100 * part / whole, 1) if whole else 0.0


def host(url: str | None) -> str:
    h = urlparse(url or "").netloc.lower()
    return h.removeprefix("www.")


def direct_url(a: dict) -> str | None:
    """The article URL when it points at the outlet (Google News redirect links are kept out of screenshots)."""
    return None if "news.google.com" in host(a.get("url")) else a.get("url")


def media_type(a: dict) -> str:
    if (a.get("outlet") or "").lower() in PUBLIC_MEDIA:
        return "publik"
    if host(a.get("url")).endswith(".go.id"):
        return "pemerintah"
    return "internasional" if a.get("lang") == "en" else "swasta"


def by(rows: list[dict], key) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for r in rows:
        k = key(r)
        if k is not None:
            out.setdefault(k, []).append(r)
    return out


def top_articles(rows: list[dict], n: int) -> list[dict]:
    """Articles with a snippet and a labelled sentiment first, polarised before neutral, newest first."""
    return sorted(rows, key=lambda a: (not a["snippet"], a.get("sentiment") is None, a.get("sentiment") == "netral",
                                       -a["published_at"].timestamp()))[:n]


def mentions(rows: list[dict], entities: list[dict]) -> dict[str, list[dict]]:
    """entity key (slug / abbr) -> the articles whose title + snippet name it. Full official names are matched and
    blanked first, so the short name "Prabowo" inside "Angga Raka Prabowo" does not count for Prabowo Subianto."""
    out: dict[str, list[dict]] = {}
    for a in rows:
        t, hit = text(a), set()
        for e in entities:
            if "full" in e and e["full"].search(t):
                hit.add(e["slug"])
                t = e.get("blank", e["full"]).sub(" ", t)
        for e in entities:
            key = e.get("slug") or e["abbr"]
            if key in hit or e["pattern"].search(t):
                out.setdefault(key, []).append(a)
    return out


def provinces(rows: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for a in rows:
        t = text(a)
        for p, pat in _PROV.items():
            if pat.search(t):
                out.setdefault(p, []).append(a)
    return out


def keywords(rows: list[dict], n: int) -> list[str]:
    """Most frequent title words (no stopwords, no numbers), for the KATA KUNCI pills."""
    c = Counter(w for a in rows for w in set(re.findall(r"[a-zA-Z][a-zA-Z-]{3,}", a["title"].lower()))
                if w not in STOPWORDS)
    return [w for w, k in c.most_common(n) if k > 1]


def hashtags(posts: list[dict], n: int) -> list[str]:
    c = Counter(h.lower().lstrip("#") for p in posts for h in (p.get("hashtags") or []) if h)
    return [f"#{h}" for h, _ in c.most_common(n)]


def daily(rows: list[dict], days: list[date]) -> list[dict]:
    """Per WIB calendar day: sentiment counts."""
    g = by(rows, lambda a: a["published_at"].astimezone(WIB).date())
    return [counts(g.get(d, [])) for d in days]


def day_range(end: date, n: int) -> list[date]:
    return [end - timedelta(days=n - 1 - i) for i in range(n)]
