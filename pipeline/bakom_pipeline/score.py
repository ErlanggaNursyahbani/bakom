"""Score flow: Viral Meter per issue, stored as a pipeline edition.

The formula is the client's reference method (Daily Brief Lite 26 Okt 2026, "Cara membaca Viral Meter";
STRAT4POLICY Metodologi: "VM = 0,6·indeks + 0,4·momentum (+5 bila ada pemicu terjadwal)"). It is mirrored by
web/src/lib/viral.ts; both read the `viral_calibration` setting (defaults: DEFAULT_CAL here,
DEFAULT_VIRAL_CALIBRATION there, migration 025), and pipeline/tests/fixtures/vm_vectors.json pins them to the
same numbers.

  VM = wViral x indeks viral + (1 - wViral) x momentum + bonus pemicu, clamped 0-100 (wViral 0,6)

- indeks viral = mean of the board-normalised log components the board has data for:
    berita 24 jam          unique (lower(title), lower(outlet)) pipeline articles tagged to the issue
    unggahan 24 jam        social_posts of the issue, every platform
    interaksi video 48 jam likes + comments + shares of the issue's videos (TikTok, YouTube, Instagram posts
                           with a view count, i.e. Reels), as recorded at fetch time
  each n(x) = 100 x ln(1 + x) / ln(1 + board max), the board being the issues scored in this edition
  ("dinormalisasi terhadap papan BAKOM"), so the top issue of a component gets 100 and an issue without
  videos gets 0 for that component. A component no issue has (social not pulled) is left out of the mean.
- momentum = 50 + 25 x log2((n 6 jam + 1) / (n 6 jam kemarin + 1)), clamped 0-100: posts in the last 6 h
  vs the same 6 h yesterday (`momentum_basis` 'posts'). With fewer than momentumMinVolume posts in the two
  windows together it falls back to the issue's articles over the same windows ('articles'), and to 50
  ('none') when those are thin too. 4x the volume of yesterday = 100, a quarter = 0.
- bonus pemicu = triggerBonus (5) when the calibration lists a scheduled trigger ("pemicu terjadwal": a
  sidang, an aksi, a deadline) for the issue on the edition date: `triggers` = [{issue, from, to, label}].
  A surge (3x yesterday's 6 h volume, at least 10) is written to `trigger` as text, without a bonus.
- Social posts keep the issue_key the Apify connector gave them; a post without one is matched on its text
  and hashtags with issues.match_issues over the active issues.

Assumptions where the reference is silent: the +1 in the momentum ratio, ln(1 + x) over the board max as the
"log-normal" scale, interactions = likes + comments + shares (views are "tayangan", not interactions), the
momentum fallback to articles, and the minimum volume of 10.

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
from .issues import match_issues
from .label import CLAUDE_MODEL, FALLBACK_MODEL

SURGE_RATIO, SURGE_MIN = 3.0, 10   # a 6 h surge worth naming in `trigger` (no bonus)
MIN_ISSUE_ARTICLES = 3       # an issue gets a snapshot from this many pipeline articles
MIN_ISSUES = 5               # an edition needs this many issues with a snapshot
MIN_WINDOW_ARTICLES = 150    # and this many pipeline articles in the 24 h window
MIN_LABELLED = 10            # % kontra needs this many labelled (Jev or one-shot) government articles
STANCE_CUT = 0.25
NEWS_HOURS, POSTS_HOURS, VIDEO_HOURS, MOMENTUM_HOURS = 24, 24, 48, 6
VIDEO_PLATFORMS = ("tiktok", "youtube")  # plus Instagram posts with a view count (Reels)
COMPONENTS = ("articles", "posts", "video")
DEDUP_DAYS = 30              # an article's earlier copy within this many days keeps it out of the window
PROTECTED_DATES = {"2026-10-20"}  # the seeded client edition; also protected by the provenance rule
DEFAULT_CFG = {"tierGoldMin": 55, "tierRedMin": 72, "siagaVmHigh": 72, "siagaKontraHigh": 60,
               "siagaVmMid": 60, "siagaKontraMid": 50}
# Mirrors DEFAULT_VIRAL_CALIBRATION (web/src/lib/viral.ts) and db/migrations/025_viral_calibration_reference.sql.
# `method` tells this shape from the fitted v1 one of migration 015 (base/span/refs), which load_cal ignores.
METHOD = "reference-2026-10"
DEFAULT_CAL = {"method": METHOD, "wViral": 0.6, "triggerBonus": 5, "momentumMinVolume": 10, "triggers": []}
EDITION_HOUR = 7              # edition D covers D-1 07:00 -> D 07:00 WIB
SOURCES = "RSS + GDELT + Google News"
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]


def round1(x: float) -> float:
    """Half up to one decimal, like JS Math.round(x * 10) / 10 (Python's round() is half-even)."""
    return math.floor(x * 10 + 0.5) / 10


def load_cal(value: dict | None) -> dict:
    """The stored calibration over the defaults; a row of another method (the v1 fit) gives the defaults."""
    if not value or value.get("method") != METHOD:
        return dict(DEFAULT_CAL)
    return {**DEFAULT_CAL, **value}


def log_scale(x: float, top: float) -> float:
    """0-100: ln(1 + x) over ln(1 + top), the board's largest value of the component; clamped."""
    if x <= 0 or top <= 0:
        return 0.0
    return max(0.0, min(100.0, math.log1p(x) / math.log1p(top) * 100))


def viral_index(values: dict[str, float], tops: dict[str, float]) -> float:
    """Mean of the log-scaled components the board has (top > 0); 0 when it has none."""
    scores = [log_scale(values.get(k, 0), tops[k]) for k in COMPONENTS if tops.get(k, 0) > 0]
    return sum(scores) / len(scores) if scores else 0.0


def momentum(cur: float, prev: float) -> float:
    """50 + 25 x log2((cur + 1) / (prev + 1)), clamped 0-100."""
    return max(0.0, min(100.0, 50 + 25 * math.log2((cur + 1) / (prev + 1))))


def momentum_of(posts: tuple[int, int], articles: tuple[int, int], min_volume: float) -> tuple[float, str, int, int]:
    """(momentum, basis, n 6 h, n same 6 h yesterday) from posts, else articles, else neutral."""
    for basis, (cur, prev) in (("posts", posts), ("articles", articles)):
        if cur + prev >= min_volume:
            return momentum(cur, prev), basis, cur, prev
    return 50.0, "none", posts[0], posts[1]


def compute_vm(viral: float, mom: float, bonus: float, cal: dict) -> float:
    raw = cal["wViral"] * viral + (1 - cal["wViral"]) * mom + bonus
    return round1(max(0.0, min(100.0, raw)))


def scheduled_trigger(key: str, date: str, cal: dict) -> str | None:
    """Label of the calibration's scheduled trigger for the issue on the edition date, if any."""
    for t in cal.get("triggers") or []:
        if t.get("issue") == key and t.get("from", date) <= date <= t.get("to", t.get("from", date)):
            return t.get("label") or "Pemicu terjadwal"
    return None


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
    """The reference's own sentence (Daily Brief Lite, Peta Isu · Viral Meter), with the live weights."""
    w = cal["wViral"]
    return (f"Viral Meter = {fmt_id(w * 100, 0)}% indeks viralitas (berita {NEWS_HOURS} jam, unggahan {POSTS_HOURS} jam, "
            f"interaksi video {VIDEO_HOURS} jam; skala log) + {fmt_id((1 - w) * 100, 0)}% momentum (unggahan "
            f"{MOMENTUM_HOURS} jam terakhir vs periode sama kemarin) + {fmt_id(cal['triggerBonus'], 0)} poin bila ada "
            f"pemicu terjadwal")


def estimate_vm(articles: int, top_articles: float, posts: int = 0, top_posts: float = 0) -> float | None:
    """Viral Meter estimate (*) for a set of articles that is not an issue (an official, a K/L, an outlet), as the
    reference prints it: "separuh dari jumlah berita, separuh dari unggahan percakapan (skala log)", each against
    the board's largest issue, posts left out when the board has none; no momentum, no bonus."""
    if not articles or not top_articles:
        return None
    return round1(viral_index({"articles": articles, "posts": posts}, {"articles": top_articles, "posts": top_posts}))


def plan(issues: dict[str, dict], gdelt: dict[str, float], prev_vm: dict[str, float], cfg: dict, cal: dict,
         window_articles: int, date: str | None = None) -> tuple[list[dict], str | None]:
    """Snapshot rows for the issues with enough data, or ([], reason) when the edition lacks data.
    issues[key] = {articles, outlets, n_lab, n_kontra, n_pro, n_interim, articles_6h, articles_6h_prev, posts,
    posts_6h, posts_6h_prev, video, video_posts}; gdelt[key] = GDELT volume in the window; date = the edition."""
    board = {k: s for k, s in issues.items() if s["articles"] >= MIN_ISSUE_ARTICLES}
    tops = {c: max((s.get(c, 0) for s in board.values()), default=0) for c in COMPONENTS}
    tagged = sum(s["articles"] for s in issues.values())
    rows = []
    for key, s in sorted(board.items()):
        values = {c: s.get(c, 0) for c in COMPONENTS}
        vi = viral_index(values, tops)
        mom, basis, cur, prev = momentum_of((s.get("posts_6h", 0), s.get("posts_6h_prev", 0)),
                                            (s.get("articles_6h", 0), s.get("articles_6h_prev", 0)),
                                            cal["momentumMinVolume"])
        label = scheduled_trigger(key, date, cal) if date else None
        bonus = float(cal["triggerBonus"]) if label else 0.0
        vm = compute_vm(vi, mom, bonus, cal)
        surge = basis != "none" and cur >= SURGE_MIN and cur >= SURGE_RATIO * max(prev, 1)
        unit = "unggahan" if basis == "posts" else "artikel"
        trigger = label or (f"{unit.capitalize()} 6 jam terakhir {cur} (kemarin {prev})" if surge else None)
        kontra = pro = None
        if s["n_lab"] >= MIN_LABELLED:
            kontra = round(s["n_kontra"] / s["n_lab"] * 100, 1)
            pro = round(s["n_pro"] / s["n_lab"] * 100, 1)
        rows.append({
            "issue_key": key, "vm": vm, "vm_prev": prev_vm.get(key), "tier": tier_of(vm, cfg),
            "level": level_of(vm, kontra, cfg), "kontra_pct": kontra, "pro_pct": pro,
            "online_share": round(s["articles"] / tagged * 100, 1) if tagged else None,
            "trigger": trigger,
            "components": {"articles": s["articles"], "outlets": s["outlets"], "posts": values["posts"],
                           "video_interactions": values["video"], "video_posts": s.get("video_posts", 0),
                           "scores": {c: round(log_scale(values[c], tops[c]), 1) if tops[c] > 0 else None
                                      for c in COMPONENTS},
                           "board_max": tops, "viral_index": round(vi, 1), "momentum": round(mom, 1),
                           "momentum_basis": basis, "momentum_6h": cur, "momentum_6h_prev": prev,
                           "trigger_bonus": bonus, "trigger_label": label, "labelled": s["n_lab"],
                           "labelled_interim": s.get("n_interim", 0), "gdelt_24h": gdelt.get(key)},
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


def _issue_stats() -> dict:
    return {"articles": 0, "outlets": 0, "n_lab": 0, "n_kontra": 0, "n_pro": 0, "n_interim": 0, "articles_6h": 0,
            "articles_6h_prev": 0, "posts": 0, "posts_6h": 0, "posts_6h_prev": 0, "video": 0, "video_posts": 0}


def is_video(p: dict) -> bool:
    return p["platform"] in VIDEO_PLATFORMS or (p["platform"] == "instagram" and p["views"] is not None)


def post_issue(p: dict, active: set[str]) -> str | None:
    """The connector's issue_key, else the first issue match_issues finds in the text and hashtags."""
    if p["issue_key"] in active:
        return p["issue_key"]
    hits = match_issues(f"{p['text'] or ''} {' '.join('#' + t for t in p['hashtags'] or [])}", active)
    return hits[0] if hits else None


def add_posts(issues: dict[str, dict], posts: list[dict], active: set[str], as_of: datetime) -> int:
    """Count the posts of (as_of - 48 h, as_of] into the issue stats; returns how many were matched by text."""
    matched = 0
    for p in posts:
        key = post_issue(p, active)
        if key is None:
            continue
        matched += p["issue_key"] != key
        s = issues.setdefault(key, _issue_stats())
        age = as_of - p["published_at"]
        if age < timedelta(hours=POSTS_HOURS):
            s["posts"] += 1
        if age < timedelta(hours=MOMENTUM_HOURS):
            s["posts_6h"] += 1
        elif timedelta(hours=24) <= age < timedelta(hours=24 + MOMENTUM_HOURS):
            s["posts_6h_prev"] += 1
        if age < timedelta(hours=VIDEO_HOURS) and is_video(p):
            s["video"] += sum(int(p[k] or 0) for k in ("likes", "comments", "shares"))
            s["video_posts"] += 1
    return matched


def load_inputs(con: psycopg.Connection, as_of: datetime) -> dict:
    cal_row = con.execute("select value, version from settings where key = 'viral_calibration'").fetchone()
    cal = load_cal(cal_row["value"] if cal_row else None)
    cal_version = cal_row["version"] if cal_row and cal_row["value"].get("method") == METHOD else None
    start = as_of - timedelta(hours=NEWS_HOURS)
    active = {r["key"] for r in con.execute("select key from issues where active").fetchall()}
    labelled = ("provenance->'label'->>'model' is not null and provenance->'label'->>'model' <> 'stub'"
                " and stance is not null and (provenance->'label'->>'about_government')::float >= 0.5")
    issues: dict[str, dict] = {}
    outlets: dict[str, set] = {}
    # One row per (issue, outlet, 24 h / last 6 h / same 6 h yesterday) over unique (title, outlet) articles; a
    # story re-dated and stored again within DEDUP_DAYS counts at its first date.
    # Only the constant `labelled` predicate is interpolated; values are bound parameters.
    for r in con.execute(  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
        f"""with a as (
              select distinct on (lower(title), lower(coalesce(outlet, ''))) issue_key, outlet, stance,
                     provenance, published_at
              from articles
              where source like 'pipeline:%%' and issue_key in (select key from issues where active)
                and published_at > %(dedup)s and published_at <= %(as_of)s
              order by lower(title), lower(coalesce(outlet, '')), published_at, id)
            select issue_key, outlet, published_at > %(start)s as in_window, published_at > %(last6)s as last6,
                   count(*) as n, count(*) filter (where {labelled}) as n_lab,
                   count(*) filter (where {labelled} and stance <= %(kontra)s) as n_kontra,
                   count(*) filter (where {labelled} and stance >= %(pro)s) as n_pro,
                   count(*) filter (where {labelled} and provenance->'label'->>'model' = any(%(interim)s)) as n_interim
            from a where published_at > %(oldest)s group by 1, 2, 3, 4""",
        {"dedup": as_of - timedelta(days=DEDUP_DAYS), "oldest": start - timedelta(hours=MOMENTUM_HOURS), "as_of": as_of, "start": start,
         "last6": as_of - timedelta(hours=MOMENTUM_HOURS), "kontra": -STANCE_CUT, "pro": STANCE_CUT,
         "interim": [CLAUDE_MODEL, FALLBACK_MODEL]}).fetchall():
        s = issues.setdefault(r["issue_key"], _issue_stats())
        if not r["in_window"]:  # (as_of - 30 h, as_of - 24 h]: the same 6 h yesterday
            s["articles_6h_prev"] += r["n"]
            continue
        s["articles"] += r["n"]
        if r["outlet"] is not None:
            outlets.setdefault(r["issue_key"], set()).add(r["outlet"])
        s["articles_6h"] += r["n"] if r["last6"] else 0
        for k in ("n_lab", "n_kontra", "n_pro", "n_interim"):
            s[k] += r[k]
    for key, names in outlets.items():
        issues[key]["outlets"] = len(names)
    posts = con.execute(
        """select platform, text, hashtags, issue_key, published_at, likes, comments, shares, views
           from social_posts where published_at > %s and published_at <= %s""",
        (as_of - timedelta(hours=VIDEO_HOURS), as_of)).fetchall()
    text_matched = add_posts(issues, posts, active, as_of)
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
    return {"issues": issues, "gdelt": gdelt, "prev": prev, "cfg": cfg, "window_articles": window_articles,
            "cal": cal, "cal_version": cal_version, "posts": len(posts), "posts_text_matched": text_matched}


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
    rows, reason = plan(inputs["issues"], inputs["gdelt"], inputs["prev"], inputs["cfg"], inputs["cal"],
                        inputs["window_articles"], date)
    out = {"rows_in": inputs["window_articles"], "rows_out": 0, "edition": date, "issues": len(rows),
           "skipped": reason, "dry_run": dry_run, "posts": inputs.get("posts"),
           "posts_text_matched": inputs.get("posts_text_matched"),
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
