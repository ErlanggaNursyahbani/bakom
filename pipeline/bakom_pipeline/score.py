"""Score flow: Viral Meter per issue over the last 24 h, stored as a pipeline edition.

The formula is mirrored by web/src/lib/viral.ts; both read the calibration from the versioned
`viral_calibration` setting (defaults: DEFAULT_CAL here, DEFAULT_VIRAL_CALIBRATION there, migration 015),
and pipeline/tests/fixtures/vm_vectors.json pins them to the same numbers.

  VM = base + span x (wViral x viral index + (1 - wViral) x momentum) / 100 + trigger bonus, clamped 0-100

- Counts are unique (lower(title), lower(outlet)) pipeline articles, so a story Google News re-dated
  and stored twice counts once.
- viral index = wArticles x n(share) + (1 - wArticles) x n(reach), where share = the issue's articles
  / all issue-tagged articles in the window and reach = its distinct outlets / all outlets that carried
  any tagged article. Shares, not raw counts: adding a source (RSS beside Google News) moves every
  count but barely moves the shares.
- n(x) = log scale between the trailing reference values, 0 at lo and 100 at hi, clamped:
  lo/hi = the lowPct/highPct percentiles of that component over every issue-day (issues with >= 3
  articles) of the previous historyDays 24 h windows with data, hi at least floorHigh. With fewer than
  minHistoryDays such windows (or minHistoryPoints values) the fixed `fallback` pair is used.
- momentum = 50 + 25 x log2((articles + 1) / (baseline + 1)), clamped 0-100; baseline = the issue's
  mean share over the previous MOMENTUM_DAYS windows with data x today's tagged total (a share again,
  so a new source is not read as a surge). 50 (momentum_basis 'none') with fewer than MIN_BASELINE_DAYS
  windows or a baseline under MIN_BASE_DAILY articles. 4x the baseline = 100, a quarter = 0.
- trigger bonus = 5 when the window has >= 3x the baseline and >= 10 articles.

base/span/wViral were fitted against the curated client edition 2026-10-20 (pipeline/README.md,
Calibration). GDELT is not scored (its Indonesian coverage is thin); its 24 h volume is kept in the
snapshot for reference.

% kontra / % pro come only from Jev labels or the interim Claude labels (one-shot or fallback, never the
stub) on articles that are about the government, and only once 10 are labelled (`labelled_interim` in the
snapshot provenance counts the Claude ones, so the UI can mark the figure as interim); otherwise they stay null ("Belum ada data") and so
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
from .label import CLAUDE_MODEL, FALLBACK_MODEL

TRIGGER_BONUS, TRIGGER_RATIO, TRIGGER_MIN = 5.0, 3.0, 10
MIN_ISSUE_ARTICLES = 3       # an issue gets a snapshot from this many pipeline articles
MIN_ISSUES = 5               # an edition needs this many issues with a snapshot
MIN_WINDOW_ARTICLES = 150    # and this many pipeline articles in the 24 h window
MIN_LABELLED = 10            # % kontra needs this many labelled (Jev or one-shot) government articles
STANCE_CUT = 0.25
MOMENTUM_DAYS = 6            # momentum baseline: mean share over this many previous windows with data
MIN_BASELINE_DAYS = 3
MIN_BASE_DAILY = 3.0         # baseline articles/day below which momentum is not computed
PROTECTED_DATES = {"2026-10-20"}  # the seeded client edition; also protected by the provenance rule
DEFAULT_CFG = {"tierGoldMin": 55, "tierRedMin": 72, "siagaVmHigh": 72, "siagaKontraHigh": 60,
               "siagaVmMid": 60, "siagaKontraMid": 50}
# Mirrors DEFAULT_VIRAL_CALIBRATION (web/src/lib/viral.ts) and db/migrations/015_viral_calibration.sql.
DEFAULT_CAL = {"historyDays": 30, "minHistoryDays": 3, "minHistoryPoints": 30, "lowPct": 10, "highPct": 95,
               "share": {"floorHigh": 0.06, "fallback": [0.005, 0.15]},
               "reach": {"floorHigh": 0.08, "fallback": [0.01, 0.2]},
               "wArticles": 0.5, "wViral": 0.5, "base": 17.7, "span": 82.4}
EDITION_HOUR = 7              # edition D covers D-1 07:00 -> D 07:00 WIB
SOURCES = "RSS + GDELT + Google News"
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]


def round1(x: float) -> float:
    """Half up to one decimal, like JS Math.round(x * 10) / 10 (Python's round() is half-even)."""
    return math.floor(x * 10 + 0.5) / 10


def percentile(values: list[float], p: float) -> float:
    """Linear interpolation between closest ranks (numpy's default)."""
    v = sorted(values)
    k = (len(v) - 1) * p / 100
    f = math.floor(k)
    c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)


def refs(history: list[float], days: int, cal: dict, kind: str) -> tuple[float, float]:
    """(lo, hi) for component `kind` ('share' | 'reach') from its trailing values, or the fallback."""
    c = cal[kind]
    if days < cal["minHistoryDays"] or len(history) < cal["minHistoryPoints"]:
        lo, hi = c["fallback"]
    else:
        lo, hi = percentile(history, cal["lowPct"]), max(c["floorHigh"], percentile(history, cal["highPct"]))
    return min(lo, hi / 2), hi


def log_range(x: float, lo: float, hi: float) -> float:
    """0 at lo, 100 at hi, on a log scale, clamped."""
    if x <= 0:
        return 0.0
    return max(0.0, min(100.0, math.log(x / lo) / math.log(hi / lo) * 100))


def momentum(cur: float | None, base: float | None) -> float | None:
    if cur is None or base is None or base < MIN_BASE_DAILY:
        return None
    return max(0.0, min(100.0, 50 + 25 * math.log2((cur + 1) / (base + 1))))


def compute_vm(viral: float, mom: float, bonus: float, cal: dict) -> float:
    raw = cal["base"] + cal["span"] * (cal["wViral"] * viral + (1 - cal["wViral"]) * mom) / 100 + bonus
    return round1(max(0.0, min(100.0, raw)))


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


def formula(cal: dict) -> str:
    w = cal["wViral"]
    return (f"VM = {fmt_id(cal['base'])} + {fmt_id(cal['span'])} × ({fmt_id(w, 2)} × indeks viral + "
            f"{fmt_id(1 - w, 2)} × momentum) / 100 + bonus pemicu")


def plan(windows: list[dict], gdelt: dict[str, float], prev_vm: dict[str, float], cfg: dict, cal: dict,
         window_articles: int) -> tuple[list[dict], str | None]:
    """Snapshot rows for the issues with enough data, or ([], reason) when the edition lacks data.
    windows[0] is the scored 24 h window, windows[i] the one i days earlier, each
    {"issues": {key: {articles, outlets, n_lab, n_kontra, n_pro}}, "articles": tagged total,
    "outlets": distinct outlets over the tagged articles}; gdelt[key] = GDELT volume in the window."""
    now, history = windows[0], [w for w in windows[1:cal["historyDays"] + 1] if w["articles"]]
    hist = {"share": [], "reach": []}
    for w in history:
        for s in w["issues"].values():
            if s["articles"] >= MIN_ISSUE_ARTICLES:
                hist["share"].append(s["articles"] / w["articles"])
                if s["outlets"]:  # a 0 would make lo 0 and log_range divide by zero
                    hist["reach"].append(s["outlets"] / w["outlets"])
    ref = {k: refs(v, len(history), cal, k) for k, v in hist.items()}
    base_windows = history[:MOMENTUM_DAYS]
    rows = []
    for key, s in sorted(now["issues"].items()):
        a = s["articles"]
        if a < MIN_ISSUE_ARTICLES:
            continue
        share, reach = a / now["articles"], s["outlets"] / now["outlets"] if now["outlets"] else 0.0
        vi = cal["wArticles"] * log_range(share, *ref["share"]) + (1 - cal["wArticles"]) * log_range(reach, *ref["reach"])
        base = None
        if len(base_windows) >= MIN_BASELINE_DAYS:
            past = [w["issues"].get(key, {}).get("articles", 0) / w["articles"] for w in base_windows]
            base = sum(past) / len(past) * now["articles"]
        mom = momentum(a, base)
        spike = mom is not None and a >= TRIGGER_MIN and a >= TRIGGER_RATIO * base
        vm = compute_vm(vi, 50.0 if mom is None else mom, TRIGGER_BONUS if spike else 0.0, cal)
        kontra = pro = None
        if s["n_lab"] >= MIN_LABELLED:
            kontra = round(s["n_kontra"] / s["n_lab"] * 100, 1)
            pro = round(s["n_pro"] / s["n_lab"] * 100, 1)
        rows.append({
            "issue_key": key, "vm": vm, "vm_prev": prev_vm.get(key), "tier": tier_of(vm, cfg),
            "level": level_of(vm, kontra, cfg), "kontra_pct": kontra, "pro_pct": pro,
            "online_share": round(share * 100, 1),
            "trigger": f"Porsi pemberitaan {fmt_id(a / base)}x rata-rata {len(base_windows)} hari sebelumnya"
                       if spike else None,
            "components": {"articles": a, "outlets": s["outlets"], "share": round(share, 4),
                           "reach": round(reach, 4), "viral_index": round(vi, 1),
                           "momentum": None if mom is None else round(mom, 1),
                           "momentum_basis": "feeds" if mom is not None else "none",
                           "baseline": None if base is None else round(base, 1),
                           "trigger_bonus": TRIGGER_BONUS if spike else 0, "labelled": s["n_lab"],
                           "labelled_interim": s.get("n_interim", 0),
                           "gdelt_24h": gdelt.get(key), "history_days": len(history),
                           "refs": {k: [round(lo, 4), round(hi, 4)] for k, (lo, hi) in ref.items()}},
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
    cal_row = con.execute("select value, version from settings where key = 'viral_calibration'").fetchone()
    cal = {**DEFAULT_CAL, **(cal_row["value"] if cal_row else {})}
    start = as_of - timedelta(hours=24)
    labelled = ("provenance->'label'->>'model' is not null and provenance->'label'->>'model' <> 'stub'"
                " and stance is not null and (provenance->'label'->>'about_government')::float >= 0.5")
    # One row per (24 h window back from as_of, issue, outlet) over unique (title, outlet) articles.
    windows = [{"issues": {}, "articles": 0, "outlets": set()} for _ in range(cal["historyDays"] + 1)]
    # Only the constant `labelled` predicate is interpolated; values are bound parameters.
    for r in con.execute(  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
        f"""with a as (
              select distinct on (lower(title), lower(coalesce(outlet, ''))) issue_key, outlet, stance,
                     provenance, published_at
              from articles
              where source like 'pipeline:%%' and issue_key in (select key from issues where active)
                and published_at > %(oldest)s and published_at <= %(as_of)s
              order by lower(title), lower(coalesce(outlet, '')), published_at, id)
            select floor(extract(epoch from (%(as_of)s - published_at)) / 86400)::int as day, issue_key, outlet,
                   count(*) as n, count(*) filter (where {labelled}) as n_lab,
                   count(*) filter (where {labelled} and stance <= %(kontra)s) as n_kontra,
                   count(*) filter (where {labelled} and stance >= %(pro)s) as n_pro,
                   count(*) filter (where {labelled} and provenance->'label'->>'model' = any(%(interim)s)) as n_interim
            from a group by 1, 2, 3""",
        {"oldest": as_of - timedelta(days=len(windows)), "as_of": as_of, "kontra": -STANCE_CUT,
         "pro": STANCE_CUT, "interim": [CLAUDE_MODEL, FALLBACK_MODEL]}).fetchall():
        w = windows[r["day"]]
        s = w["issues"].setdefault(r["issue_key"], {"articles": 0, "outlets": 0, "n_lab": 0, "n_kontra": 0, "n_pro": 0,
                                                    "n_interim": 0})
        s["articles"] += r["n"]
        s["outlets"] += r["outlet"] is not None
        for k in ("n_lab", "n_kontra", "n_pro", "n_interim"):
            s[k] += r[k]
        w["articles"] += r["n"]
        if r["outlet"] is not None:
            w["outlets"].add(r["outlet"])
    for w in windows:
        w["outlets"] = len(w["outlets"])
    window_articles = con.execute(
        "select count(*) as n from articles where source like 'pipeline:%%' and published_at > %s and published_at <= %s",
        (start, as_of)).fetchone()["n"]
    gdelt = {r["issue_key"]: float(r["cur"]) for r in con.execute(
        """select split_part(series_key, ':', 2) as issue_key, sum(value) as cur from series
           where series_key like 'issue:%%:gdelt_articles' and ts > %s and ts <= %s group by 1""",
        (start, as_of)).fetchall()}
    prev = {r["issue_key"]: float(r["vm"]) for r in con.execute(
        """select distinct on (s.issue_key) s.issue_key, s.vm from issue_snapshots s
           join editions e on e.date = s.edition_date and e.provenance ? 'pipeline'
           where s.edition_date < %s and s.vm is not null order by s.issue_key, s.edition_date desc""",
        (edition_date(as_of),)).fetchall()}
    setting = con.execute("select value from settings where key = 'viral_meter'").fetchone()
    cfg = {**DEFAULT_CFG, **(setting["value"] if setting else {})}
    return {"windows": windows, "gdelt": gdelt, "prev": prev, "cfg": cfg, "window_articles": window_articles,
            "cal": cal, "cal_version": cal_row["version"] if cal_row else None}


def write(con: psycopg.Connection, date: str, as_of: datetime, rows: list[dict], inputs: dict,
          sources: str = SOURCES, quiet: bool = False) -> None:
    """quiet: suppress the issue_snapshots notification trigger for this transaction (a recalibration
    rescore is not news; migration 015)."""
    window = window_label(as_of - timedelta(hours=24), as_of, sources)
    prov = {"pipeline": "score", "as_of": as_of.isoformat(), "viral_meter": inputs["cfg"],
            "viral_calibration": {**inputs["cal"], "version": inputs["cal_version"]}}
    with con.transaction():
        if quiet:
            con.execute("set local bakom.suppress_notifications = 'on'")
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
                 Jsonb({"pipeline": "score", "as_of": as_of.isoformat(), "formula": formula(inputs["cal"]),
                        "calibration_version": inputs["cal_version"], **r["components"]})))
            con.execute(
                "insert into series (series_key, ts, value) values (%s, %s, %s) "
                "on conflict (series_key, ts) do update set value = excluded.value",
                (f"issue:{r['issue_key']}:vm", as_of, r["vm"]))


def run(con: psycopg.Connection, dry_run: bool = False, as_of: datetime | None = None,
        sources: str = SOURCES, quiet: bool = False) -> dict:
    """Score the 24 h ending at `as_of` (default now) into edition_date(as_of)."""
    as_of = as_of or now_utc()
    date = edition_date(as_of)
    existing = con.execute("select provenance from editions where date = %s", (date,)).fetchone()
    inputs = load_inputs(con, as_of)
    rows, reason = plan(inputs["windows"], inputs["gdelt"], inputs["prev"], inputs["cfg"], inputs["cal"],
                        inputs["window_articles"])
    out = {"rows_in": inputs["window_articles"], "rows_out": 0, "edition": date, "issues": len(rows),
           "skipped": reason, "dry_run": dry_run,
           "preview": [{k: r[k] for k in ("issue_key", "vm", "tier", "level", "kontra_pct")} for r in rows]}
    if not edition_writable(date, existing):
        return {**out, "skipped": f"edisi {date} bukan buatan pipeline (seed/manual), tidak ditimpa"}
    if reason:
        return out
    if not dry_run:
        write(con, date, as_of, rows, inputs, sources, quiet)
        out["rows_out"] = len(rows)
    return out


def rescore_all(con: psycopg.Connection) -> dict:
    """Re-score every pipeline edition, oldest first (so vm_prev chains), with notifications suppressed.
    Each keeps its as_of, except one whose as_of belongs to another date (a rolling run from before the
    07:00 editions), which is scored at its own D 07:00."""
    editions = []
    for e in con.execute("select date, as_of from editions where provenance ? 'pipeline' order by date").fetchall():
        date = e["date"].isoformat()
        as_of = e["as_of"]
        if as_of is None or edition_date(as_of) != date:
            as_of = datetime.combine(e["date"], dtime(EDITION_HOUR), WIB)
        res = run(con, as_of=as_of, quiet=True)
        tiers = {t: sum(p["tier"] == t for p in res["preview"]) for t in ("red", "gold", "grey")}
        editions.append({"edition": date, "as_of": as_of.isoformat(), "written": res["rows_out"] > 0,
                         "skipped": res["skipped"], "tiers": tiers})
    return {"rows_in": len(editions), "rows_out": sum(e["written"] for e in editions), "editions": editions}
