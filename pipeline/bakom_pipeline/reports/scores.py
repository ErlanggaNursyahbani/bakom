"""MAS and PRS for the Laporan v2 builders (daily_lite, media_v2, pejabat, topik).

MAS (Media Agenda Score, -100..+100, one decimal) = the difference between pro and kontra headlines, weighted by media
type (the 26 Okt reference, Media Summary p3: "bobot media nasional/asing 1,0, daerah 0,75, dan media pemerintah 0,5"):
100 x sum(weight x label) / sum(weight), label = +1 pro / 0 netral / -1 kontra. The label is the sign of
articles.stance (Jev), or articles.sentiment when there is no stance, so the pro/netral/kontra bars of a report and its
MAS count the same headlines. Media types (media_class): "publik" (ANTARA, RRI, TVRI, InfoPublik) and "pemerintah"
(.go.id sites, ministries, Polri/Tribrata, Pemda) weigh 0.5; "nasional" (NATIONAL) and "asing" (foreign or not in
Indonesian) 1.0; every other outlet is "daerah" (regional and other portals) at 0.75. Articles without a label are left
out; no label at all gives None ("belum ada data"), never 0.

PRS (Public Reaction Score) needs stance-labelled comments (Apify comment pull, not built yet), so prs() is None
for now and the templates show "belum terhubung" (handover-laporan-v2.md, PRS fallback).
"""
import re
from datetime import datetime
from urllib.parse import urlparse

import psycopg

WEIGHT = {"nasional": 1.0, "asing": 1.0, "daerah": 0.75, "publik": 0.5, "pemerintah": 0.5}
PUBLIC = {"antara", "antara english", "antara foto", "rri", "tvri", "tvri news", "infopublik"}
# National private outlets (lowercase outlet names as the feeds spell them); the rest is regional or other portals.
NATIONAL = {
    "detik", "detikcom", "tribunnews", "tribunnews.com", "kompas", "kompas.com", "kompas.id", "kompas tv", "kompastv",
    "media indonesia", "cnbc indonesia", "cnn indonesia", "jpnn", "jpnn.com", "viva", "viva.co.id", "liputan6",
    "liputan6.com", "inews", "inews.id", "okezone", "sindonews", "kumparan", "republika", "kontan", "tempo", "tempo.co",
    "warta ekonomi", "jawa pos", "jawapos", "katadata", "metro tv", "metrotvnews", "bisnis", "bisnis.com",
    "bloomberg technoz", "rmol.id", "rm.id", "rakyat merdeka", "suara", "suara.com", "inilah.com", "investor.id",
    "investortrust", "beritasatu", "tirto", "tirto.id", "idn times", "merdeka", "merdeka.com", "medcom.id", "tvonenews",
    "tvone", "idx channel", "hukumonline", "elshinta", "genpi.co", "akurat.co", "voi.id", "gatra", "kumparan.com",
    "the jakarta post", "jakarta globe", "tempo english", "harian kompas", "koran tempo", "rcti+", "mnc portal",
    "okezone.com", "sindonews.com", "antvklik", "idntimes", "cnbcindonesia", "katadata.co.id", "disway", "harian disway",
    "kontan.co.id", "bisnis indonesia", "ntvnews.id", "nusantaratv", "law-justice.co", "monitor indonesia"}
FOREIGN = {"bbc", "bbc indonesia", "bbc news indonesia", "voa indonesia", "dw", "reuters", "bloomberg", "al jazeera",
           "the straits times", "straits times", "cna", "channel newsasia", "south china morning post", "scmp",
           "nikkei asia", "the guardian", "financial times", "associated press", "ap news", "afp", "the diplomat"}
# Government outlets by name (Google News links hide the .go.id host)
GOV = re.compile(r"^(?:kementerian|kemenko|kemen[a-z]+\b|pemerintah|pemprov|pemkab|pemkot|direktorat|sekretariat|setkab|"
                 r"presiden ri|website resmi|tribrata|media hub|humas|media center|divisi humas|polri|polda|polres|bnpb|"
                 r"bpbd|badan |dinas |diskominfo|kominfo|komdigi|portal resmi)", re.IGNORECASE)
_SIGN = {"positif": 1, "netral": 0, "negatif": -1}


def media_class(a: dict) -> str:
    """publik / pemerintah / nasional / asing / daerah of an article (dict with outlet, url and lang)."""
    o = (a.get("outlet") or "").strip().lower()
    if o in PUBLIC:
        return "publik"
    host = urlparse(a.get("url") or "").netloc.lower().split(":")[0]
    if host.endswith(".go.id") or GOV.match(o):
        return "pemerintah"
    if o in NATIONAL:
        return "nasional"
    if o in FOREIGN or (a.get("lang") or "id") not in ("id", "ms"):
        return "asing"
    return "daerah"


def weight(a: dict) -> float:
    return WEIGHT[media_class(a)]


def label(a: dict) -> int | None:
    """+1 pro / 0 netral / -1 kontra: the sign of stance, else the sentiment label; None when neither exists."""
    s = a.get("stance")
    if s is not None:
        s = float(s)
        return 1 if s > 0 else -1 if s < 0 else 0
    return _SIGN.get(a.get("sentiment") or "")


def mas(rows: list[dict], _weights=None) -> float | None:
    """MAS of article rows (dicts with outlet, url, lang and stance / sentiment, as build_common.articles returns), one
    decimal. The second argument (the outlet weights of an earlier version) is ignored."""
    num = den = 0.0
    for a in rows:
        if (v := label(a)) is None:
            continue
        w = weight(a)
        num += w * v
        den += w
    return round(100 * num / den, 1) if den else None


def mas_by(rows: list[dict], _weights=None, key=None) -> dict:
    """{key(row): MAS} for each group of rows (e.g. key=lambda a: a['issue_key'] or a['outlet'])."""
    groups: dict = {}
    for a in rows:
        if (k := key(a)) is not None:
            groups.setdefault(k, []).append(a)
    return {k: mas(g) for k, g in groups.items()}


def weight_sql(p: dict) -> str:
    """media_class weights as a SQL expression over columns outlet, url and lang (params added to p)."""
    p.update(w_pub=sorted(PUBLIC), w_nat=sorted(NATIONAL), w_for=sorted(FOREIGN),
             w_gov=GOV.pattern.replace("(?:", "(").replace(r"\b", r"\M"))
    return ("(case when lower(trim(outlet)) = any(%(w_pub)s) then 0.5"
            " when url ~* '^https?://[^/]*\\.go\\.id([:/]|$)' or trim(outlet) ~* %(w_gov)s then 0.5"
            " when lower(trim(outlet)) = any(%(w_nat)s) then 1.0"
            " when lower(trim(outlet)) = any(%(w_for)s) or coalesce(lang, 'id') not in ('id', 'ms') then 1.0"
            " else 0.75 end)")


def label_sql() -> str:
    """label() in SQL over columns stance and sentiment."""
    return ("(case when stance is not null then sign(stance)::int when sentiment = 'positif' then 1"
            " when sentiment = 'netral' then 0 when sentiment = 'negatif' then -1 end)")


def outlet_weights(_con: psycopg.Connection | None = None, _end: datetime | None = None) -> dict:
    """The outlet weights of an earlier MAS (each outlet's share of 30 days of articles): mas() weighs by media type
    now, so this is {}; kept for the builders that still pass weights along."""
    return {}


def prs(*_args, **_kwargs) -> None:
    """Public Reaction Score: None until comment data exists (see module docstring)."""
    return
