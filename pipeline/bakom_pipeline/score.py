"""Score flow: Viral Meter per issue over the last 24 h, stored as a pipeline edition.

VM (0-100) = 0,6 x viral index + 0,4 x momentum + trigger bonus, the same formula as
web/src/lib/viral.ts `computeVm`:

- viral index = mean of two log-normalized components from our own feeds: pipeline
  articles about the issue (ref 150) and distinct outlets carrying it (ref 20);
  log1p(x) / log1p(ref) x 100, capped at 100. GDELT volume is not a component: its
  Indonesian coverage is thin (6 BBM articles in a week while the feeds carried 29 in a day),
  so it would pull down exactly the issues GDELT happened to answer for.
- momentum = 50 + 25 x log2((last 24 h + 1) / (daily mean of the 6 days before + 1)), from
  the GDELT volume timeline, a ratio, so thin coverage matters less; 4x the baseline = 100, a
  quarter = 0. 50 (flat), recorded as momentum_basis 'none', when GDELT has no baseline or
  the baseline is under 3 articles a day (too few to tell a trend from noise).
- trigger bonus = 5 when the last 24 h is at least 3x the baseline and at least 10
  articles; the snapshot's `trigger` then says so in plain words.

% kontra / % pro come only from Jev labels (never the stub) on articles that are about the
government, and only once 10 are labelled; otherwise they stay null ("Belum ada data") and so
does the level. Tier and level use the `viral_meter` setting, mirroring viral.ts. `vm_prev` comes
from the previous pipeline edition only: the seeded editions were scored by analysts with another
method, so a delta against them would show movement that is only a change of method.

Edition D covers D-1 07:00 -> D 07:00 WIB: a run at or before 07:00 WIB writes today's edition, a later
one the next day's, so the 07:00 freeze (as_of = 07:00) closes edition D and the rolling runs after it
build D+1. Snapshots are written only when enough data exists. An edition the pipeline did not create
(seed, manual) is never overwritten.
"""
import math
from datetime import datetime, timedelta
from datetime import time as dtime

import psycopg
from psycopg.types.json import Jsonb

from .config import WIB, now_utc

REF_ARTICLES, REF_OUTLETS = 150, 20
W_VIRAL, W_MOMENTUM = 0.6, 0.4
TRIGGER_BONUS, TRIGGER_RATIO, TRIGGER_MIN = 5.0, 3.0, 10
MIN_ISSUE_ARTICLES = 3       # an issue gets a snapshot from this many pipeline articles
MIN_ISSUES = 5               # an edition needs this many issues with a snapshot
MIN_WINDOW_ARTICLES = 150    # and this many pipeline articles in the 24 h window
MIN_LABELLED = 10            # % kontra needs this many Jev-labelled government articles
STANCE_CUT = 0.25
MIN_BASELINE_DAYS = 3
MIN_BASE_DAILY = 3.0         # GDELT baseline articles/day below which momentum is not computed
PROTECTED_DATES = {"2026-10-20"}  # the seeded client edition; also protected by the provenance rule
DEFAULT_CFG = {"tierGoldMin": 55, "tierRedMin": 72, "siagaVmHigh": 72, "siagaKontraHigh": 60,
               "siagaVmMid": 60, "siagaKontraMid": 50}
EDITION_HOUR = 7              # edition D covers D-1 07:00 -> D 07:00 WIB
SOURCES = "RSS + GDELT + Google News"
_MONTHS = "Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des".split()


def log_normalize(value: float, ref_max: float) -> float:
    if value <= 0 or ref_max <= 0:
        return 0.0
    return min(100.0, math.log1p(value) / math.log1p(ref_max) * 100)


def viral_index(articles: int, outlets: int) -> float:
    return (log_normalize(articles, REF_ARTICLES) + log_normalize(outlets, REF_OUTLETS)) / 2


def momentum(cur: float | None, base: float | None) -> float | None:
    if cur is None or base is None or base < MIN_BASE_DAILY:
        return None
    return max(0.0, min(100.0, 50 + 25 * math.log2((cur + 1) / (base + 1))))


def compute_vm(viral: float, mom: float, bonus: float = 0.0) -> float:
    return round(max(0.0, min(100.0, W_VIRAL * viral + W_MOMENTUM * mom + bonus)), 1)


def tier_of(vm: float, cfg: dict) -> str:
    return "red" if vm > cfg["tierRedMin"] else "gold" if vm > cfg["tierGoldMin"] else "grey"


def level_of(vm: float, kontra: float | None, cfg: dict) -> str | None:
    if kontra is None:
        return None
    high = vm > cfg["siagaVmHigh"] and kontra >= cfg["siagaKontraHigh"]
    mid = vm >= cfg["siagaVmMid"] and kontra >= cfg["siagaKontraMid"]
    return "siaga" if high or mid else "waspada"


def fmt_id(x: float, digits: int = 1) -> str:
    return f"{x:,.{digits}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def plan(stats: dict[str, dict], gdelt: dict[str, dict], prev_vm: dict[str, float], cfg: dict,
         window_articles: int) -> tuple[list[dict], str | None]:
    """Snapshot rows for the issues with enough data, or ([], reason) when the edition lacks data.
    stats[key] = {n, outlets, n_lab, n_kontra, n_pro}; gdelt[key] = {cur, base}."""
    rows = []
    tagged_total = sum(s["n"] for s in stats.values()) or 1
    for key in sorted(set(stats) | set(gdelt)):
        s = stats.get(key, {"n": 0, "outlets": 0, "n_lab": 0, "n_kontra": 0, "n_pro": 0})
        g = gdelt.get(key, {})
        cur, base = g.get("cur"), g.get("base")
        if s["n"] < MIN_ISSUE_ARTICLES:
            continue
        mom = momentum(cur, base)
        spike = mom is not None and cur >= TRIGGER_MIN and cur >= TRIGGER_RATIO * max(base, 1)
        vi = viral_index(s["n"], s["outlets"])
        vm = compute_vm(vi, 50.0 if mom is None else mom, TRIGGER_BONUS if spike else 0.0)
        kontra = pro = None
        if s["n_lab"] >= MIN_LABELLED:
            kontra = round(s["n_kontra"] / s["n_lab"] * 100, 1)
            pro = round(s["n_pro"] / s["n_lab"] * 100, 1)
        rows.append({
            "issue_key": key, "vm": vm, "vm_prev": prev_vm.get(key), "tier": tier_of(vm, cfg),
            "level": level_of(vm, kontra, cfg), "kontra_pct": kontra, "pro_pct": pro,
            "online_share": round(s["n"] / tagged_total * 100, 1),
            "trigger": f"Lonjakan pemberitaan {fmt_id(cur / max(base, 1))}x rata-rata harian 6 hari"
                       " sebelumnya (GDELT)" if spike else None,
            "components": {"articles": s["n"], "outlets": s["outlets"], "gdelt_24h": cur,
                           "gdelt_daily_base": None if base is None else round(base, 2),
                           "viral_index": round(vi, 1), "momentum": None if mom is None else round(mom, 1),
                           "momentum_basis": "gdelt" if mom is not None else "none",
                           "trigger_bonus": TRIGGER_BONUS if spike else 0, "labelled": s["n_lab"]},
        })
    if window_articles < MIN_WINDOW_ARTICLES:
        return [], f"hanya {window_articles} artikel pipeline dalam 24 jam (min. {MIN_WINDOW_ARTICLES})"
    if len(rows) < MIN_ISSUES:
        return [], f"hanya {len(rows)} isu dengan data cukup (min. {MIN_ISSUES})"
    rows.sort(key=lambda r: -r["vm"])
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return rows, None


def edition_writable(date: str, existing: dict | None) -> bool:
    """A date is writable when it has no edition yet, or the pipeline created the one it has."""
    if date in PROTECTED_DATES:
        return False
    return existing is None or bool((existing.get("provenance") or {}).get("pipeline"))


def edition_date(as_of: datetime) -> str:
    """D for as_of in (D-1 07:00, D 07:00] WIB."""
    t = as_of.astimezone(WIB) - timedelta(hours=EDITION_HOUR)
    return (t.date() + timedelta(days=t.time() > dtime(0))).isoformat()


def freeze_as_of(now: datetime) -> datetime:
    """The latest 07:00 WIB at or before `now`: the as_of of the edition the daily freeze closes."""
    t = now.astimezone(WIB)
    end = datetime.combine(t.date(), dtime(EDITION_HOUR), WIB)
    return end if end <= t else end - timedelta(days=1)


def window_label(start: datetime, end: datetime, sources: str = SOURCES) -> str:
    def f(t: datetime) -> str:
        t = t.astimezone(WIB)
        return f"{t.day} {_MONTHS[t.month - 1]} {t:%H.%M}"
    return f"{f(start)} – {f(end)} WIB · pipeline {sources}"


# ---------------------------------------------------------------------------- DB


def load_inputs(con: psycopg.Connection, as_of: datetime) -> dict:
    start = as_of - timedelta(hours=24)
    labelled = ("provenance->'label'->>'model' is not null and provenance->'label'->>'model' <> 'stub'"
                " and stance is not null and (provenance->'label'->>'about_government')::float >= 0.5")
    stats = {r["issue_key"]: r for r in con.execute(
        f"""select issue_key, count(*) as n, count(distinct outlet) as outlets,
                   count(*) filter (where {labelled}) as n_lab,
                   count(*) filter (where {labelled} and stance <= %s) as n_kontra,
                   count(*) filter (where {labelled} and stance >= %s) as n_pro
            from articles
            where source like 'pipeline:%%' and issue_key is not null
              and published_at > %s and published_at <= %s
            group by issue_key""",
        (-STANCE_CUT, STANCE_CUT, start, as_of)).fetchall()}
    window_articles = con.execute(
        "select count(*) as n from articles where source like 'pipeline:%%' and published_at > %s and published_at <= %s",
        (start, as_of)).fetchone()["n"]
    gdelt = {}
    for r in con.execute(
        """select split_part(series_key, ':', 2) as issue_key, min(ts) as first_ts,
                  sum(value) filter (where ts > %(start)s and ts <= %(as_of)s) as cur,
                  sum(value) filter (where ts <= %(start)s) as prior
           from series where series_key like 'issue:%%:gdelt_articles'
             and ts > %(week)s and ts <= %(as_of)s
           group by 1""",
        {"start": start, "as_of": as_of, "week": as_of - timedelta(days=7)}).fetchall():
        days = (start - r["first_ts"]).total_seconds() / 86400
        base = r["prior"] / days if r["prior"] is not None and days >= MIN_BASELINE_DAYS else None
        gdelt[r["issue_key"]] = {"cur": r["cur"] or 0.0, "base": base}
    active = {r["key"] for r in con.execute("select key from issues where active").fetchall()}
    stats = {k: v for k, v in stats.items() if k in active}
    gdelt = {k: v for k, v in gdelt.items() if k in active}
    prev = {r["issue_key"]: float(r["vm"]) for r in con.execute(
        """select distinct on (s.issue_key) s.issue_key, s.vm from issue_snapshots s
           join editions e on e.date = s.edition_date and e.provenance ? 'pipeline'
           where s.edition_date < %s and s.vm is not null order by s.issue_key, s.edition_date desc""",
        (edition_date(as_of),)).fetchall()}
    setting = con.execute("select value from settings where key = 'viral_meter'").fetchone()
    cfg = {**DEFAULT_CFG, **(setting["value"] if setting else {})}
    return {"stats": stats, "gdelt": gdelt, "prev": prev, "cfg": cfg, "window_articles": window_articles}


def write(con: psycopg.Connection, date: str, as_of: datetime, rows: list[dict], cfg: dict,
          sources: str = SOURCES) -> None:
    window = window_label(as_of - timedelta(hours=24), as_of, sources)
    prov = {"pipeline": "score", "as_of": as_of.isoformat(), "viral_meter": cfg}
    with con.transaction():
        con.execute(
            """insert into editions (date, as_of, "window", provenance) values (%s, %s, %s, %s)
               on conflict (date) do update set as_of = excluded.as_of, "window" = excluded."window",
                 provenance = excluded.provenance, updated_at = now()
               where editions.provenance ? 'pipeline'""",
            (date, as_of, window, Jsonb(prov)))
        owned = con.execute("select 1 from editions where date = %s and provenance ? 'pipeline'", (date,)).fetchone()
        if not owned:
            raise RuntimeError(f"edisi {date} bukan buatan pipeline; snapshot tidak ditulis")
        con.execute("delete from issue_snapshots where edition_date = %s", (date,))
        # One vm point per edition: drop this edition's earlier rolling points (a 5-minute rescore would
        # otherwise add one per issue per run). The previous edition's 07:00 point is outside (strict >).
        opened = datetime.fromisoformat(date).replace(hour=EDITION_HOUR, tzinfo=WIB) - timedelta(days=1)
        con.execute("delete from series where series_key like 'issue:%%:vm' and ts > %s and ts < %s", (opened, as_of))
        for r in rows:
            con.execute(
                """insert into issue_snapshots (edition_date, issue_key, vm, vm_prev, tier, level, kontra_pct,
                     pro_pct, online_share, trigger, rank, provenance)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (date, r["issue_key"], r["vm"], r["vm_prev"], r["tier"], r["level"], r["kontra_pct"],
                 r["pro_pct"], r["online_share"], r["trigger"], r["rank"],
                 Jsonb({"pipeline": "score", "as_of": as_of.isoformat(), "formula":
                        "VM = 0,6 × indeks viral + 0,4 × momentum + bonus pemicu", **r["components"]})))
            con.execute(
                "insert into series (series_key, ts, value) values (%s, %s, %s) "
                "on conflict (series_key, ts) do update set value = excluded.value",
                (f"issue:{r['issue_key']}:vm", as_of, r["vm"]))


def run(con: psycopg.Connection, dry_run: bool = False, as_of: datetime | None = None,
        sources: str = SOURCES) -> dict:
    """Score the 24 h ending at `as_of` (default now) into edition_date(as_of)."""
    as_of = as_of or now_utc()
    date = edition_date(as_of)
    existing = con.execute("select provenance from editions where date = %s", (date,)).fetchone()
    inputs = load_inputs(con, as_of)
    rows, reason = plan(inputs["stats"], inputs["gdelt"], inputs["prev"], inputs["cfg"], inputs["window_articles"])
    out = {"rows_in": inputs["window_articles"], "rows_out": 0, "edition": date, "issues": len(rows),
           "skipped": reason, "dry_run": dry_run,
           "preview": [{k: r[k] for k in ("issue_key", "vm", "tier", "level", "kontra_pct")} for r in rows]}
    if not edition_writable(date, existing):
        return {**out, "skipped": f"edisi {date} bukan buatan pipeline (seed/manual), tidak ditimpa"}
    if reason:
        return out
    if not dry_run:
        write(con, date, as_of, rows, inputs["cfg"], sources)
        out["rows_out"] = len(rows)
    return out
