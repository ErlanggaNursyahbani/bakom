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

The same step labels raw social comments (social_comments, PRS) when that table exists: see run_comments.
"""
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import httpx
import psycopg
from psycopg.types.json import Jsonb

from . import comment_clean, db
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
    """Label pending articles, then pending social comments (result under "comments"). A comment failure never
    fails the article step; an article failure is raised after the comments ran."""
    err = None
    try:
        out = run_articles(con, dry_run, limit, ask, claude)
    except Exception as exc:  # noqa: BLE001 - re-raised below, after the comments
        err, out = exc, {}
    try:
        comments = run_comments(con, dry_run=dry_run, ask=ask, claude=claude)
    except Exception as exc:  # noqa: BLE001 - PRS is optional; its failure is reported, not fatal
        log.warning("label komentar gagal: %s", exc)
        comments = {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
    if err:
        raise err
    if comments:
        out["comments"] = comments
    return out


def run_articles(con: psycopg.Connection, dry_run: bool = False, limit: int = 2000,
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


# --- Social comments (PRS) -------------------------------------------------------------------------------------
# Raw comments from social_comments (migration 026) get a class and a stance toward the government on their
# issue, with the post they reply to as context: P pro, K kontra, N netral, I irrelevant, B bot/template.
# Empty, emoji-only and very short comments are classed I, and copy-paste text from several accounts B, by rule
# (model 'rule', no API call). The rest go to Jev, or to the Claude Code fallback with no key or no credits; a
# batch Claude cannot answer stays unlabelled for the next run (no stub: a keyword stance on a comment means
# nothing). I and B keep stance null; provenance.label = {model, class, about_government, at[, rule]}.

COMMENT_LIMIT = 4000        # comments per run: a whole day of PRS comments (19 isu x 200) in the daily run
COMMENT_CLAUDE_CAP = 4000   # the same on the Claude fallback (Jev without credits), so paid comments get labelled
RULE_MODEL = "rule"
POST_CHARS = 600
COMMENT_CHARS = 800
COMMENT_INTRO = ("This is a public comment (`comment`) on an Indonesian social media post (`post`, on"
                 " `platform`), collected for the monitored national issue `issue`.")
COMMENT_CLASSES = {
    "P": "Pro: the comment supports, defends, thanks or praises the government, an official or a government"
         " policy on this issue.",
    "K": "Kontra: the comment criticises, mocks, blames, distrusts or is angry at the government, an official"
         " or a government policy on this issue.",
    "N": "Netral: the comment is about the issue or the government but takes no side: a question, a plain fact,"
         " a prayer or worry with no blame, or mixed views.",
    "I": "Irrelevant: the comment is about something else: the post's creator, a joke, a greeting, a tag of a"
         " friend, or nothing readable.",
    "B": "Bot or template: spam, promotion, a link drop, giveaway or buzzer copy-paste text.",
}
COMMENT_LEVELS = [
    "Strongly against the government on this issue: open anger, mockery, blame or distrust",
    "Somewhat against the government on this issue: complaint, doubt or criticism",
    "Neutral toward the government, or no view on it",
    "Somewhat with the government on this issue: approval, patience or trust",
    "Strongly with the government on this issue: praise, thanks or open defence",
]


def comment_questions() -> dict:
    return {
        "class": {"type": "choice", "instructions": f"{COMMENT_INTRO} The government means {GOVERNMENT}. Which"
                  " class fits the comment? Judge the comment itself; the post is only context.",
                  "criteria": COMMENT_CLASSES},
        "stance": {"type": "score", "instructions": f"{COMMENT_INTRO} What does the commenter think of"
                   f" {GOVERNMENT}, on this issue? A comment with no view on the government is neutral.",
                   "criteria": COMMENT_LEVELS},
    }


def comment_state(row: dict, issue_names: dict[str, str]) -> dict:
    fold = lambda s: re.sub(r"\s+", " ", s or "").strip()
    key = row.get("issue_key")
    issue = ISSUES.get(key, {}).get("about") or issue_names.get(key) or key or "none"
    return {"platform": row.get("platform") or "", "issue": issue, "post": fold(row.get("post_text"))[:POST_CHARS],
            "comment": fold(row.get("text"))[:COMMENT_CHARS]}


def comments_table(con: psycopg.Connection) -> bool:
    """social_comments exists (migration 026 applied): one catalog lookup, nothing else."""
    rows = con.execute("select to_regclass('social_comments') is not null as ok").fetchall()
    return bool(rows and rows[0]["ok"])


def pending_comments(con: psycopg.Connection, real: bool, limit: int) -> list[dict]:
    """Unlabelled comments with their post's text; with a Jev key also those the Claude fallback labelled."""
    redo = "or c.provenance->'label'->>'model' = %s" if real else ""
    # Only the constant `redo` is interpolated; values are bound parameters.
    return con.execute(  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
        f"""select c.id, c.post_id, c.platform, c.text, c.author_hash, c.likes,
                   coalesce(c.issue_key, p.issue_key) as issue_key, p.text as post_text,
                   c.provenance->'label'->>'model' as model
            from social_comments c join social_posts p on p.id = c.post_id
            where c.provenance->'label' is null {redo}
            order by c.published_at desc nulls last limit %s""",
        ((FALLBACK_MODEL,) if real else ()) + (limit,),
    ).fetchall()


def comment_rules(rows: list[dict]) -> dict:
    """id -> (class, rule) for comments decided without a model: empty/short -> I, template -> B. Templates are
    looked for per issue, among the rows given."""
    out = {}
    for r in rows:
        if why := comment_clean.junk_reason(r.get("text")):
            out[r["id"]] = ("I", why)
    by_issue: dict = {}
    for r in rows:
        if r["id"] not in out:
            by_issue.setdefault(r.get("issue_key"), []).append(r)
    for group in by_issue.values():
        for i in comment_clean.templates(group):
            out[i] = ("B", "template")
    return out


def parse_comment(res: dict) -> dict:
    """{stance, label} for one comment from a Jev-shaped answer. Raises on a malformed one."""
    a = res["answers"]
    cls = a["class"].get("choice")
    if cls not in COMMENT_CLASSES:
        raise ValueError(f"kelas komentar tidak dikenal: {cls!r}")
    stance = stance_value(a["stance"]["probabilities"]) if cls in ("P", "K", "N") else None
    return {"stance": stance, "label": {
        "model": res.get("model") or MODEL, "class": cls,
        "class_conf": round(max(0.0, min(1.0, float(a["class"].get("confidence") or 0))), 3),
        "about_government": cls in ("P", "K"), "at": now_utc().isoformat()}}


def comment_prompt(states: list[dict]) -> str:
    classes = "\n".join(f"- {k}: {v}" for k, v in COMMENT_CLASSES.items())
    levels = "\n".join(f"{i}. {t}" for i, t in enumerate(COMMENT_LEVELS, 1))
    items = "\n".join(json.dumps({"i": n, **s}, ensure_ascii=False) for n, s in enumerate(states))
    return ("Label each public comment below on an Indonesian social media post (one JSON object per line: the"
            " platform, the monitored issue, the post as context, the comment).\n\n"
            f"The government means {GOVERNMENT}.\n\nclass: judge the comment itself; the post is only context.\n"
            f"{classes}\n\nlevel: what the commenter thinks of the government on this issue; no view is 3.\n"
            f"{levels}\n\nComments:\n{items}\n\n"
            'Answer with only a JSON array, one object per comment, no prose: [{"i": 0, "class": "K", "level": 2},'
            " ...]")


def ask_claude_comments(states: list[dict], call: Callable[[str], str] = call_claude) -> list[dict]:
    """Jev-shaped answers for a batch (model claude-fallback). Raises unless every comment has a valid one."""
    out = call(comment_prompt(states))
    by_i = {int(x["i"]): x for x in json.loads(out[out.index("["):out.rindex("]") + 1])}
    res = []
    for n in range(len(states)):
        x = by_i[n]
        cls, level = x["class"], x["level"]
        if cls not in COMMENT_CLASSES or type(level) is not int or level not in range(1, 6):
            raise ValueError(f"jawaban claude tidak valid untuk komentar {n}")
        res.append({"model": FALLBACK_MODEL, "answers": {
            "class": {"type": "choice", "choice": cls, "confidence": ONESHOT_CONF},
            "stance": {"type": "score", "probabilities": {str(level - 1): 1.0}, "confidence": ONESHOT_CONF},
        }, "usage": {"input_tokens": 0}})
    return res


def run_comments(con: psycopg.Connection, dry_run: bool = False, limit: int = COMMENT_LIMIT,
                 ask: Callable[[dict, dict], dict] | None = None, claude: Callable[[str], str] = call_claude) -> dict:
    """Label pending social comments. {} when the table does not exist yet; no model call without pending rows."""
    if not comments_table(con):
        return {}
    try:
        key = api_key()
    except NoKey:
        key = None
    rows = pending_comments(con, real=key is not None, limit=limit)
    if dry_run or not rows:
        return {"rows_in": len(rows), "rows_out": 0, "dry_run": dry_run}
    names = {r["key"]: r["name"] for r in con.execute("select key, name from issues").fetchall()}
    rules = comment_rules([r for r in rows if r["model"] is None])
    rest = [r for r in rows if r["id"] not in rules]
    qs = comment_questions()
    results, errors = [], []  # (row, answer)
    first = None
    if rest and key:
        if ask is None:
            http = httpx.Client()
            ask = lambda st, q: ask_typesafe(st, q, key, http)
        one = lambda r: (r, ask(comment_state(r, names), qs))
        first = _safe(one, rest[0])  # the probe, as for articles
        if not isinstance(first[2], NoCredits):
            with ThreadPoolExecutor(max_workers=WORKERS) as pool:
                done = [first] + list(pool.map(lambda r: _safe(one, r), rest[1:]))
            results = [(r, a) for r, a, e in done if not e]
            errors = [str(e)[:200] for _, _, e in done if e][:5]
        else:
            db.source_error(con, "typesafe", str(first[2]))
    if rest and (not key or isinstance(first[2], NoCredits)):
        todo = [r for r in rest if r["model"] is None][:COMMENT_CLAUDE_CAP]
        batches = [todo[i:i + CLAUDE_BATCH] for i in range(0, len(todo), CLAUDE_BATCH)]

        def batch(b):
            try:
                return list(zip(b, ask_claude_comments([comment_state(r, names) for r in b], claude))), None
            except Exception as exc:  # noqa: BLE001 - the batch stays unlabelled for the next run
                return [], f"claude: {type(exc).__name__}: {str(exc)[:160]}"

        with ThreadPoolExecutor(max_workers=CLAUDE_WORKERS) as pool:
            for got, err in pool.map(batch, batches):
                results += got
                errors += [err] if err else []
    at = now_utc().isoformat()
    writes = [(None, {"model": RULE_MODEL, "class": cls, "rule": rule, "about_government": False, "at": at}, i)
              for i, (cls, rule) in rules.items()]
    failed = 0
    for row, res in results:
        try:
            cols = parse_comment(res)
        except Exception as exc:  # noqa: BLE001 - one bad answer must not drop the batch
            failed += 1
            if len(errors) < 5:
                errors.append(str(exc)[:200])
            continue
        writes.append((cols["stance"], cols["label"], row["id"]))
    with con.transaction():
        for stance, meta, i in writes:
            con.execute(
                """update social_comments set stance = %s,
                     provenance = coalesce(provenance, '{}') || jsonb_build_object('label', %s::jsonb)
                   where id = %s""", (stance, Jsonb(meta), i))
    classes = Counter(m["class"] for _, m, _ in writes)
    models = Counter(m["model"] for _, m, _ in writes)
    return {"rows_in": len(rows), "rows_out": len(writes), "failed": failed, "errors": errors[:5],
            "classes": dict(classes), "models": dict(models)}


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

