"""Keyword sets per tracked issue (keys = issues.key in the DB).

The DB is the source of truth: `issues.keywords` / `issues.about` (migration 024), which also hold the issues
discover.py adds. `load_issues(con)` refreshes ISSUES and the matcher from it in place, so every `from .issues import ISSUES`
sees the same dict; SEED below is the starting set, and what ISSUES holds before a load or on a DB without those
columns. Used three ways: the GDELT query per issue, the keyword stub labeller, and the
description Jev reads for each issue option. Keep phrases lowercase. Matching is case-insensitive
and whole-word: short tokens (mbg, bbm, kpk) never hit inside other words, and a phrase matches as
a phrase (its words in order, any whitespace between them). It is the only issue tagger: a search
hit (Google News / GDELT query) counts for an issue only when this matcher finds the issue in the
article's title or snippet (label.choose_issue).
"""
import re

import psycopg

SEED: dict[str, dict] = {
    "2-tahun-pemerintahan": {
        "about": "capaian dan evaluasi dua tahun pemerintahan Prabowo-Gibran",
        "keywords": ["2 tahun prabowo", "dua tahun prabowo", "2 tahun pemerintahan",
                     "dua tahun pemerintahan", "2 tahun prabowo-gibran", "dua tahun prabowo-gibran"],
    },
    "3-juta-rumah": {
        "about": "program 3 juta rumah, perumahan rakyat dan rumah subsidi",
        "keywords": ["3 juta rumah", "tiga juta rumah", "rumah subsidi", "flpp", "program perumahan"],
    },
    "ckg": {
        "about": "program Cek Kesehatan Gratis (CKG)",
        "keywords": ["cek kesehatan gratis", "pemeriksaan kesehatan gratis", "ckg"],
    },
    "demo-20-oktober": {
        "about": "demonstrasi atau aksi mahasiswa dan masyarakat sipil 20 Oktober",
        "keywords": ["demo 20 oktober", "aksi 20 oktober", "demo mahasiswa", "aksi mahasiswa",
                     "bem si", "bem ui"],
    },
    "hilirisasi-bbm": {
        "about": "hilirisasi, harga dan pasokan BBM, subsidi energi",
        "keywords": ["hilirisasi", "bbm", "pertalite", "pertamax", "solar subsidi", "antrean spbu"],
    },
    "ihsg-msci-danantara": {
        "about": "IHSG, indeks MSCI, pasar modal, rupiah dan Danantara",
        "keywords": ["ihsg", "msci", "danantara", "bursa efek", "pasar saham", "rupiah melemah"],
    },
    "ijazah-posisi-wapres": {
        "about": "polemik ijazah dan posisi Wakil Presiden Gibran",
        "keywords": ["ijazah gibran", "ijazah jokowi", "ijazah palsu", "pemakzulan gibran", "posisi wapres"],
    },
    "kabinet-reshuffle": {
        "about": "kabinet, reshuffle dan pergantian menteri",
        "keywords": ["reshuffle", "perombakan kabinet", "kocok ulang kabinet", "kabinet merah putih"],
    },
    "karhutla": {
        "about": "kebakaran hutan dan lahan, kabut asap",
        "keywords": ["karhutla", "kebakaran hutan", "kebakaran lahan", "kabut asap", "titik panas"],
    },
    "kopdes-gaji-asn": {
        "about": "Koperasi Desa Merah Putih dan gaji ASN",
        "keywords": ["koperasi desa merah putih", "kopdes", "koperasi merah putih", "gaji asn", "gaji pns"],
    },
    "korupsi-hukum": {
        "about": "korupsi dan penegakan hukum (KPK, Kejaksaan, Polri)",
        "keywords": ["korupsi", "kpk", "kejagung", "kejaksaan agung", "tipikor", "gratifikasi"],
    },
    "mbg": {
        "about": "program Makan Bergizi Gratis (MBG) dan Badan Gizi Nasional",
        "keywords": ["makan bergizi gratis", "mbg", "badan gizi nasional", "sppg"],
    },
    "sekolah-rakyat": {
        "about": "program Sekolah Rakyat",
        "keywords": ["sekolah rakyat"],
    },
    "serangan-saudi": {
        "about": "serangan di Arab Saudi dan keselamatan jemaah Indonesia",
        "keywords": ["serangan saudi", "serangan arab saudi", "dubes saudi", "jemaah umrah aman"],
    },
    "survei-kepuasan": {
        "about": "survei kepuasan publik terhadap pemerintah",
        "keywords": ["survei kepuasan", "kepuasan publik", "tingkat kepuasan", "kepuasan terhadap pemerintah"],
    },
    "swasembada-pangan": {
        "about": "swasembada pangan, beras, Bulog dan ketahanan pangan",
        "keywords": ["swasembada", "ketahanan pangan", "bulog", "cadangan beras", "harga beras"],
    },
}


def _pattern(keywords: list[str]) -> re.Pattern:
    alts = "|".join(r"\s+".join(map(re.escape, k.split())) for k in sorted(keywords, key=len, reverse=True))
    return re.compile(rf"(?<![\w-])(?:{alts})(?![\w-])", re.IGNORECASE)


ISSUES: dict[str, dict] = {k: {**v, "keywords": list(v["keywords"])} for k, v in SEED.items()}
_PATTERNS: dict[str, re.Pattern] = {}


def _compile() -> None:
    _PATTERNS.clear()
    _PATTERNS.update({key: _pattern(v["keywords"]) for key, v in ISSUES.items() if v.get("keywords")})


_compile()


def set_issues(issues: dict[str, dict]) -> None:
    """Replace ISSUES (in place) and recompile the matcher: {key: {"about", "keywords"}}."""
    ISSUES.clear()
    ISSUES.update(issues)
    _compile()


def load_issues(con: psycopg.Connection) -> dict[str, dict]:
    """ISSUES from the `issues` table: SEED, overridden and extended by every row with keywords (active or not;
    callers filter by active keys). On a DB without the 024 columns ISSUES stays as it is."""
    try:
        rows = con.execute("select key, name, about, keywords from issues").fetchall()
    except psycopg.errors.UndefinedColumn:
        if not con.autocommit:
            con.rollback()
        return ISSUES
    out = {k: {**v, "keywords": list(v["keywords"])} for k, v in SEED.items()}
    for r in rows:
        kws = [k.strip().lower() for k in r.get("keywords") or [] if k and k.strip()]
        if kws:
            seed = SEED.get(r["key"], {})
            out[r["key"]] = {"about": r.get("about") or seed.get("about") or r.get("name") or r["key"], "keywords": kws}
    set_issues(out)
    return ISSUES


def match_issues(text: str, keys: set[str] | None = None) -> list[str]:
    """Issue keys whose keywords occur in `text`, most hits first."""
    hits = []
    for key, pat in _PATTERNS.items():
        if keys is not None and key not in keys:
            continue
        n = len(pat.findall(text or ""))
        if n:
            hits.append((n, key))
    return [k for _, k in sorted(hits, key=lambda h: -h[0])]
