"""Label flow: stance toward the government and issue choice per pipeline article, by Jev.

One TypeSafe System One call per article carries three questions answered in parallel
(request/response shapes ported from orbita/ops/stance.py and classify.py):

- `stance`  score, 5 levels from strongly against to strongly with the Indonesian
            government -> expected level mapped to -1..+1 (`stance_value`)
- `about_government`  noul, probability the article is about the government at all
- `issue`   choice over the active tracked issues plus "none of these"

The key comes from TYPESAFE_API_KEY in the process environment only; it is never
printed, logged or stored. With no key the flow falls back to a keyword stub whose
answers are flagged `provenance.label.model = 'stub'`. Stub stances are a pipeline
smoke test, not a judgement: score.py ignores them for % kontra, the stub never
writes `sentiment`, and a later run with a key relabels every stub row.

Until Jev is connected, a one-time sample was labelled by Claude Code reading the titles
(`apply_oneshot`, model `claude-oneshot`). Those labels count for % kontra like Jev's, are marked
as interim in the UI, never overwrite a Jev label, and a run with a key relabels them too.

When TypeSafe answers 402 (no credits) the run falls back to the Claude Code CLI (`claude -p`, model
`claude-fallback`): batches of titles per call, capped per run, labels that count and show as interim
like the one-shot ones and are relabelled once Jev answers again. A batch the CLI cannot answer gets
stub labels, so issues are still tagged.
"""
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import httpx
import psycopg
from psycopg.types.json import Jsonb

from . import db
from .config import now_utc
from .issues import ISSUES, load_issues, match_issues

log = logging.getLogger(__name__)

ENDPOINT = "https://api.typesafe.ai/v1/systemone"
MODEL = "jev-1.13.0"
STUB_MODEL = "stub"
CLAUDE_MODEL = "claude-oneshot"
FALLBACK_MODEL = "claude-fallback"
REPLACEABLE = (STUB_MODEL, CLAUDE_MODEL, FALLBACK_MODEL)  # a run with a Jev key relabels these
CLAUDE_BATCH = 50       # articles per `claude -p` call
CLAUDE_CAP = 300        # articles per run on the fallback, so the Claude quota is not burned
CLAUDE_TIMEOUT = 240    # seconds per call
CLAUDE_WORKERS = 3
ONESHOT_CONF = 0.6  # stance_conf for a one-shot label: one reader, titles only
TEXT_CHARS = 1500
WORKERS = 6
ISSUE_MIN_CONF = 0.5
SENTIMENT_CUT = 0.25  # |stance| at or above this is positif / negatif
NONE = "none of these"

GOVERNMENT = ("the Indonesian government: the president and the cabinet, ministries, the parliament"
              " (DPR, MPR), regional governments and governors, the police, the military, the courts,"
              " state agencies and state companies, or a government policy, law, budget or programme")
INTRO = "This is an Indonesian online news article: its `title` and `snippet`, published by `outlet`."
STANCE_LEVELS = [
    ("Strongly against the government: openly criticises, mocks or exposes the government, an official"
     " or a policy, or centres public anger, protest, corruption, failure or harm caused by the state"),
    ("Somewhat against the government: reports a government action or official mainly through its"
     " problems, costs, complaints, doubts or victims"),
    ("Neutral, or not about the government: a balanced or purely factual report on the government, or"
     " an article about something else entirely, such as sport, entertainment, crime between private"
     " people, the weather or a product"),
    ("Somewhat with the government: reports a government action or official mainly through its benefits,"
     " progress, help given or achievements"),
    ("Strongly with the government: praises the government, an official or a policy, promotes a"
     " government programme, or reads like a government announcement"),
]


class NoKey(RuntimeError):
    pass


class NoCredits(RuntimeError):
    """TypeSafe answered 402: the organisation has no API credits left."""


def api_key() -> str:
    key = os.environ.get("TYPESAFE_API_KEY", "").strip()
    if not key:
        raise NoKey("TYPESAFE_API_KEY tidak diset")
    return key


def questions(issues: list[dict]) -> tuple[dict, dict[str, str]]:
    """The three questions, and issue option name -> issue key."""
    options = {i["name"]: i["key"] for i in issues}
    criteria = {i["name"]: ISSUES.get(i["key"], {}).get("about") or i["name"] for i in issues}
    criteria[NONE] = "The article is about none of the issues above."
    return {
        "stance": {
            "type": "score",
            "instructions": f"{INTRO} How does the article present {GOVERNMENT}? Judge the framing of the"
                            " article itself (what it highlights, its tone), not whether the policy is good."
                            " An article with no government subject is neutral.",
            "criteria": STANCE_LEVELS,
        },
        "about_government": {
            "type": "noul",
            "instructions": f"{INTRO} Is this article about {GOVERNMENT}?",
            "criteria": {
                "true": "The article reports or comments on what the government, an official or a state"
                        " institution did, said, decided or plans, or on a government policy.",
                "false": "The article is about something else, with no government actor or policy in it.",
            },
        },
        "issue": {
            "type": "choice",
            "instructions": f"{INTRO} Which of these monitored national issues is the article about? Pick"
                            " an issue only when the article reports that same issue.",
            "criteria": criteria,
        },
    }, options


def state_of(article: dict) -> dict:
    fold = lambda s: re.sub(r"\s+", " ", s or "").strip()
    return {"outlet": article.get("outlet") or "", "title": fold(article["title"]),
            "snippet": fold(article.get("snippet"))[:TEXT_CHARS]}


def ask_typesafe(state: dict, qs: dict, key: str, http: httpx.Client) -> dict:
    """One System One call; 429/5xx and network errors retried with backoff. Errors carry the API's
    response body, never the request, so the key cannot leak into a message."""
    body = {"state": state, "model": MODEL, "questions": qs}
    for attempt in range(5):
        try:
            r = http.post(ENDPOINT, json=body, timeout=60,
                          headers={"Authorization": f"Bearer {key}"})
        except httpx.HTTPError as exc:
            if attempt < 4:
                time.sleep(min(2 ** attempt, 10))
                continue
            raise RuntimeError(f"TypeSafe tidak terjangkau: {type(exc).__name__}") from None
        if r.status_code in (429, 500, 502, 503, 529) and attempt < 4:
            time.sleep(min(2 ** attempt, 10))
            continue
        if r.status_code == 402:
            raise NoCredits(f"TypeSafe menjawab 402: {r.text[:160]}")
        if r.status_code != 200:
            raise RuntimeError(f"TypeSafe menjawab {r.status_code}: {r.text[:160]}")
        return r.json()
    raise RuntimeError("TypeSafe terus menolak")


_AGAINST = {"tolak", "demo", "protes", "kritik", "korupsi", "gagal", "marah", "kecewa", "rugi", "tuntut", "desak",
            "anjlok", "keracunan", "polemik", "bobrok", "mangkrak"}
_WITH = {"resmi", "luncurkan", "bantuan", "berhasil", "prestasi", "gratis", "apresiasi", "dukung", "capaian",
         "meningkat", "tumbuh", "sukses"}
_GOV = {"pemerintah", "presiden", "menteri", "kementerian", "dpr", "mpr", "polri", "polisi", "tni", "gubernur",
        "pemprov", "kebijakan", "anggaran", "apbn", "prabowo", "gibran", "istana", "bupati", "wali", "kota", "kpk",
        "kejagung"}


def ask_stub(state: dict, qs: dict, issue_keys: dict[str, str]) -> dict:
    """Keyword answer in the API's shape. Flagged model='stub'; never a judgement to show as real."""
    text = f"{state['title']} {state['snippet']}"
    words = set(re.findall(r"[a-z]+", text.lower()))
    gov = 0.85 if words & _GOV else 0.1
    lean = len(words & _WITH) - len(words & _AGAINST)
    level = 2 if gov < 0.5 else max(0, min(4, 2 + lean))
    probs = {str(i): 0.0 for i in range(5)}
    probs[str(level)] = 1.0
    by_key = {v: k for k, v in issue_keys.items()}
    hits = match_issues(text, set(by_key))
    choice = by_key[hits[0]] if hits else NONE
    return {"model": STUB_MODEL, "answers": {
        "stance": {"type": "score", "probabilities": probs, "confidence": 0.3},
        "about_government": {"type": "noul", "noul": gov},
        "issue": {"type": "choice", "choice": choice, "confidence": 0.6 if hits else 0.5},
    }, "usage": {"input_tokens": 0}}


def claude_prompt(states: list[dict], issues: list[dict]) -> str:
    levels = "\n".join(f"{i}. {t}" for i, t in enumerate(STANCE_LEVELS, 1))
    opts = "\n".join(f"- {i['key']}: {ISSUES.get(i['key'], {}).get('about') or i['name']}" for i in issues)
    arts = "\n".join(json.dumps({"i": n, "outlet": s["outlet"], "title": s["title"], "snippet": s["snippet"][:300]},
                                ensure_ascii=False) for n, s in enumerate(states))
    return ("Label each Indonesian online news article below (one JSON object per line).\n\n"
            f"The government means {GOVERNMENT}.\n\n"
            "level: how the article presents the government. Judge the framing of the article itself (what it"
            " highlights, its tone), not whether the policy is good. An article with no government subject is 3.\n"
            f"{levels}\n\ngov: true if the article is about the government, false otherwise.\n\n"
            "issue: the key of the monitored national issue the article reports, only when it reports that same"
            f" issue, else null:\n{opts}\n\nArticles:\n{arts}\n\n"
            'Answer with only a JSON array, one object per article, no prose: [{"i": 0, "level": 3, "gov": false,'
            ' "issue": null}, ...]')


def claude_bin() -> str | None:
    home = os.path.expanduser("~/.local/bin/claude")  # launchd's PATH may lack ~/.local/bin
    return shutil.which("claude") or (home if os.access(home, os.X_OK) else None)


def call_claude(prompt: str) -> str:
    """One `claude -p` call with no tools, run outside the repo so no project instructions load."""
    exe = claude_bin()
    if not exe:
        raise RuntimeError("claude CLI tidak ditemukan")
    r = subprocess.run([exe, "-p", "--model", "sonnet", "--tools", "", "--strict-mcp-config",
                        "--no-session-persistence", "--output-format", "text"],
                       input=prompt, capture_output=True, text=True, timeout=CLAUDE_TIMEOUT, check=False,
                       cwd=tempfile.gettempdir())
    if r.returncode != 0:
        raise RuntimeError(f"claude keluar {r.returncode}: {(r.stderr or r.stdout)[-160:]}")
    return r.stdout


def ask_claude(states: list[dict], issues: list[dict], issue_keys: dict[str, str],
               call: Callable[[str], str] = call_claude) -> list[dict]:
    """Answers for a batch in the API's shape (model claude-fallback). Raises unless the reply is a JSON
    array with one valid answer per article."""
    out = call(claude_prompt(states, issues))
    by_i = {int(x["i"]): x for x in json.loads(out[out.index("["):out.rindex("]") + 1])}
    names = {v: k for k, v in issue_keys.items()}
    res = []
    for n in range(len(states)):
        x = by_i[n]
        level, gov, issue = x["level"], x["gov"], x.get("issue")
        if type(level) is not int or level not in range(1, 6) or not isinstance(gov, bool) or (issue is not None and issue not in names):
            raise ValueError(f"jawaban claude tidak valid untuk artikel {n}")
        res.append({"model": FALLBACK_MODEL, "answers": {
            "stance": {"type": "score", "probabilities": {str(level - 1): 1.0}, "confidence": ONESHOT_CONF},
            "about_government": {"type": "noul", "noul": 0.9 if gov else 0.1},
            "issue": {"type": "choice", "choice": names.get(issue, NONE), "confidence": ONESHOT_CONF},
        }, "usage": {"input_tokens": 0}})
    return res


def fallback(rows: list[dict], qs: dict, issues: list[dict], issue_keys: dict[str, str],
             call: Callable[[str], str] = call_claude) -> tuple[list[tuple], list[str]]:
    """(row, answer, None) per row, from Claude in batches; a batch Claude fails gets stub answers."""
    batches = [rows[i:i + CLAUDE_BATCH] for i in range(0, len(rows), CLAUDE_BATCH)]

    def one(batch):
        states = [state_of(r) for r in batch]
        try:
            return ask_claude(states, issues, issue_keys, call), None
        except Exception as exc:  # noqa: BLE001 - a failed batch is stub-labelled, not dropped
            return [ask_stub(s, qs, issue_keys) for s in states], f"claude: {type(exc).__name__}: {str(exc)[:160]}"

    with ThreadPoolExecutor(max_workers=CLAUDE_WORKERS) as pool:
        done = list(pool.map(one, batches))
    results = [(r, a, None) for b, (answers, _) in zip(batches, done) for r, a in zip(b, answers)]
    return results, [e for _, e in done if e]


def stance_value(probabilities: dict) -> float:
    """Expected level of the 5-level score mapped onto -1 (against) .. +1 (with)."""
    p = [float(probabilities.get(str(i), 0) or 0) for i in range(5)]
    total = sum(p)
    if total <= 0:
        raise ValueError("jawaban stance tanpa probabilitas")
    expected = sum(i * v for i, v in enumerate(p)) / total
    return round(max(-1.0, min(1.0, (expected - 2) / 2)), 3)


def search_hint(hints: list[str], text: str, keys: set[str]) -> str | None:
    """The first search hint (the Google News / GDELT query's issue) whose own keywords occur in the
    article text. A search hit alone is not enough: Google matches short tokens loosely."""
    matched = set(match_issues(text, keys))
    return next((k for k in hints if k in matched), None)


def parse_answer(res: dict, issue_keys: dict[str, str], gdelt_hint: list[str], text: str = "") -> dict:
    """Columns for one article from one response. Raises on a malformed response.
    `text` = title + snippet, checked against a search hint's keywords."""
    a = res["answers"]
    model = res.get("model") or MODEL
    stance = stance_value(a["stance"]["probabilities"])
    about = max(0.0, min(1.0, float(a["about_government"]["noul"])))
    choice, conf = a["issue"].get("choice"), float(a["issue"].get("confidence") or 0)
    issue = issue_keys.get(choice) if conf >= ISSUE_MIN_CONF else None
    hint = None if issue else search_hint(gdelt_hint, text, set(issue_keys.values()))
    sentiment = None
    if model != STUB_MODEL:
        sentiment = "positif" if stance >= SENTIMENT_CUT else "negatif" if stance <= -SENTIMENT_CUT else "netral"
    return {
        "stance": stance,
        "stance_conf": round(max(0.0, min(1.0, float(a["stance"].get("confidence") or 0))), 3),
        "sentiment": sentiment,
        "issue_key": issue or hint,
        "label": {"model": model, "about_government": round(about, 3), "issue_conf": round(conf, 3),
                  "issue_from": ("claude" if model == FALLBACK_MODEL else "jev") if issue and model != STUB_MODEL else "keyword" if issue else
                  "gdelt" if hint else None,
                  "at": now_utc().isoformat()},
    }


def pending(con: psycopg.Connection, real: bool, limit: int) -> list[dict]:
    """Pipeline articles with no label yet; with a real key also every stub, one-shot or fallback one."""
    stub_clause = "or provenance->'label'->>'model' = any(%s)" if real else ""
    # Only the constant stub_clause is interpolated; values are bound parameters.
    return con.execute(  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
        f"""select id, title, snippet, outlet, provenance->'label'->>'model' as model,
                   coalesce(provenance->'gdelt_issues', '[]')
                   || coalesce(provenance->'gnews_issues', '[]') as gdelt
            from articles where source like 'pipeline:%%'
              and (provenance->'label' is null {stub_clause})
            order by published_at desc nulls last limit %s""",
        ((list(REPLACEABLE),) if real else ()) + (limit,),
    ).fetchall()


def active_issues(con: psycopg.Connection) -> list[dict]:
    """Active issues (key, name); also refreshes the keyword matcher from the DB, so issues discover.py added
    are tagged too."""
    load_issues(con)
    return con.execute("select key, name from issues where active order by key").fetchall()


def run(con: psycopg.Connection, dry_run: bool = False, limit: int = 2000,
        ask: Callable[[dict, dict], dict] | None = None, claude: Callable[[str], str] = call_claude) -> dict:
    """Label pending articles. `ask(state, questions)` and `claude(prompt)` override the transports (tests)."""
    try:
        key = api_key()
    except NoKey:
        key = None
    issues = active_issues(con)
    qs, issue_keys = questions(issues)
    rows = pending(con, real=key is not None, limit=limit)
    mode = MODEL if key else STUB_MODEL
    if dry_run or not rows:
        return {"rows_in": len(rows), "rows_out": 0, "model": mode, "dry_run": dry_run}
    if ask is None:
        if key:
            http = httpx.Client()
            ask = lambda st, q: ask_typesafe(st, q, key, http)
        else:
            ask = lambda st, q: ask_stub(st, q, issue_keys)

    def one(row):
        return row, ask(state_of(row), qs)

    ok, failed, errors, tokens = 0, 0, [], 0
    first = _safe(one, rows[0])  # a probe: no credits shows on the first answer, not after 2000 calls
    if isinstance(first[2], NoCredits):
        db.source_error(con, "typesafe", str(first[2]))
        # Only unlabelled or stub rows: the fallback does not redo its own or the one-shot labels.
        rows = [r for r in rows if r["model"] in (None, STUB_MODEL)][:CLAUDE_CAP]
        results, errors = fallback(rows, qs, issues, issue_keys, claude)
        used = {res["model"] for _, res, _ in results}
        key, mode = None, FALLBACK_MODEL if FALLBACK_MODEL in used else STUB_MODEL
    else:
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            results = [first] + list(pool.map(lambda r: _safe(one, r), rows[1:]))
    with con.transaction():
        for row, res, err in results:
            try:
                if err:
                    raise err
                st = state_of(row)
                cols = parse_answer(res, issue_keys, list(row["gdelt"]), f"{st['title']} {st['snippet']}")
            except Exception as exc:  # noqa: BLE001 - one bad answer must not drop the batch
                failed += 1
                if len(errors) < 5:
                    errors.append(str(exc)[:200])
                continue
            tokens += int((res.get("usage") or {}).get("input_tokens") or 0)
            con.execute(
                """update articles set stance = %s, stance_conf = %s, sentiment = %s, issue_key = %s,
                     provenance = coalesce(provenance, '{}') || jsonb_build_object('label', %s::jsonb)
                   where id = %s""",
                (cols["stance"], cols["stance_conf"], cols["sentiment"], cols["issue_key"],
                 Jsonb(cols["label"]), row["id"]),
            )
            ok += 1
    source = "typesafe" if key else None
    if source and ok:
        db.source_ok(con, source, ok)
    elif source and failed:
        db.source_error(con, source, "; ".join(errors))
    if failed and not ok:
        raise RuntimeError(f"semua {failed} label gagal: {'; '.join(errors)}")
    return {"rows_in": len(rows), "rows_out": ok, "failed": failed, "errors": errors,
            "model": mode, "input_tokens": tokens}


def retag(con: psycopg.Connection, dry_run: bool = False) -> dict:
    """Re-derive issue_key of already-labelled pipeline articles with the current matcher, without calling
    any API: stub labels and keyword tags take the keyword match, a search-hint tag stays only when the hint's keywords
    occur in the title/snippet, a Jev choice is kept. Run after changing keywords or the tagging rule."""
    keys = {r["key"] for r in active_issues(con)}
    rows = con.execute(
        """select id, title, snippet, outlet, issue_key, provenance->'label'->>'model' as model,
                  provenance->'label'->>'issue_from' as issue_from,
                  coalesce(provenance->'gdelt_issues', '[]') || coalesce(provenance->'gnews_issues', '[]') as gdelt
           from articles where source like 'pipeline:%%' and provenance->'label' is not null""").fetchall()
    changes = []
    for r in rows:
        if r["issue_from"] in ("jev", "claude"):
            continue
        st = state_of(r)
        text = f"{st['title']} {st['snippet']}"
        # A keyword tag on a Jev row comes from discover.py (an issue Jev could not pick yet): kept on keywords too.
        hits = match_issues(text, keys) if r["model"] in REPLACEABLE or r["issue_from"] == "keyword" else []
        issue = hits[0] if hits else search_hint(list(r["gdelt"]), text, keys)
        source = "keyword" if hits else "gdelt" if issue else None
        if issue != r["issue_key"] or source != r["issue_from"]:
            changes.append((issue, source, r["id"], r["issue_key"]))
    out = {"rows_in": len(rows), "rows_out": len(changes),
           "untagged": sum(1 for c in changes if c[3] and not c[0]),
           "retagged": sum(1 for c in changes if c[3] and c[0] and c[0] != c[3]),
           "tagged": sum(1 for c in changes if c[0] and not c[3]), "dry_run": dry_run}
    if not dry_run and changes:
        with con.transaction(), con.cursor() as cur:
            cur.executemany(
                """update articles set issue_key = %s, provenance = jsonb_set(provenance, '{label,issue_from}',
                     coalesce(to_jsonb(%s::text), 'null')) where id = %s""", [c[:3] for c in changes])
    return out


def apply_oneshot(con: psycopg.Connection, labels: list[tuple[int, int, bool]], dry_run: bool = False) -> dict:
    """Write one-shot labels: (article id, level 1-5 from against to with the government, about the
    government). Each label goes to every pipeline row with the same (title, outlet), like score.py's
    unique count, but only to rows that are unlabelled, stub or one-shot: a Jev label is never touched.
    The issue tag is left as it is."""
    out = {"rows_in": len(labels), "rows_out": 0, "skipped_jev": 0, "missing": 0, "dry_run": dry_run}
    at = now_utc().isoformat()
    with con.transaction():
        for art_id, level, about in labels:
            if level not in range(1, 6):
                raise ValueError(f"level {level} di luar 1-5 (artikel {art_id})")
            stance = (level - 3) / 2
            sentiment = "positif" if stance >= SENTIMENT_CUT else "negatif" if stance <= -SENTIMENT_CUT else "netral"
            meta = {"model": CLAUDE_MODEL, "about_government": 0.9 if about else 0.1, "at": at}
            rows = con.execute(
                """select a.id, a.provenance->'label'->>'model' as model from articles a join articles r
                     on r.id = %s and lower(a.title) = lower(r.title)
                    and lower(coalesce(a.outlet, '')) = lower(coalesce(r.outlet, ''))
                   where a.source like 'pipeline:%%'""", (art_id,)).fetchall()
            if not rows:
                out["missing"] += 1
                continue
            ids = [r["id"] for r in rows if r["model"] is None or r["model"] in REPLACEABLE]
            out["skipped_jev"] += len(rows) - len(ids)
            if ids and not dry_run:
                con.execute(
                    """update articles set stance = %s, stance_conf = %s, sentiment = %s,
                         provenance = coalesce(provenance, '{}') || jsonb_build_object('label',
                           coalesce(provenance->'label', '{}') || %s::jsonb)
                       where id = any(%s)""", (stance, ONESHOT_CONF, sentiment, Jsonb(meta), ids))
            out["rows_out"] += len(ids)
    return out


def _safe(fn, row):
    try:
        r, res = fn(row)
        return r, res, None
    except Exception as exc:  # noqa: BLE001
        return row, None, exc

