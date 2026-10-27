"""MAS and PRS for the Laporan v2 builders (daily_lite, media_v2, pejabat, topik).

MAS (Media Agenda Score, -100..+100) = the outlet-weighted mean of the headline stance (articles.stance, -1..+1 from
Jev) of a set of articles, x 100. An outlet's weight is its share of all articles in the 30 days before the edition
closes, so a national outlet that carries many stories moves MAS more than a small one. Articles without a stance
are left out; no stance at all gives None ("belum ada data"), never 0.

PRS (Public Reaction Score) needs stance-labelled comments (Apify comment pull, not built yet), so prs() is None
for now and the templates show "belum terhubung" (handover-laporan-v2.md, PRS fallback).
"""
from datetime import datetime, timedelta

import psycopg

WEIGHT_DAYS = 30


def outlet_weights(con: psycopg.Connection, end: datetime) -> dict[str, float]:
    """{lower(outlet): share of articles in (end - 30 d, end]}; shares sum to 1."""
    rows = con.execute(
        """select lower(outlet) as outlet, count(*) as n from articles
           where outlet is not null and published_at > %s and published_at <= %s group by 1""",
        (end - timedelta(days=WEIGHT_DAYS), end)).fetchall()
    total = sum(r["n"] for r in rows)
    return {r["outlet"]: r["n"] / total for r in rows} if total else {}


def mas(rows: list[dict], weights: dict[str, float]) -> int | None:
    """MAS of article rows (dicts with 'outlet' and 'stance', as build_common.articles returns)."""
    num = den = 0.0
    for a in rows:
        if a.get("stance") is None or not a.get("outlet"):
            continue
        w = weights.get(a["outlet"].lower(), 0.0)
        num += w * float(a["stance"])
        den += w
    return round(100 * num / den) if den else None


def mas_by(rows: list[dict], weights: dict[str, float], key) -> dict:
    """{key(row): MAS} for each group of rows (e.g. key=lambda a: a['issue_key'] or a['outlet'])."""
    groups: dict = {}
    for a in rows:
        if (k := key(a)) is not None:
            groups.setdefault(k, []).append(a)
    return {k: mas(g, weights) for k, g in groups.items()}


def prs(*_args, **_kwargs) -> None:
    """Public Reaction Score: None until comment data exists (see module docstring)."""
    return None

