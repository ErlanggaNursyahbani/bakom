import contextlib

import httpx
import pytest

from bakom_pipeline import label

ISSUES = [{"key": "karhutla", "name": "Karhutla"}, {"key": "mbg", "name": "MBG"}]


def test_questions_carry_issue_options_and_none():
    qs, keys = label.questions(ISSUES)
    assert set(qs) == {"stance", "about_government", "issue"}
    assert keys == {"Karhutla": "karhutla", "MBG": "mbg"}
    assert label.NONE in qs["issue"]["criteria"] and len(qs["stance"]["criteria"]) == 5


def test_parse_jev_answer(fixture_json):
    _, keys = label.questions(ISSUES)
    cols = label.parse_answer(fixture_json("jev_response.json"), keys, [])
    assert cols["stance"] == -0.65  # expected level 0,7 -> (0,7 - 2) / 2
    assert cols["sentiment"] == "negatif"
    assert cols["issue_key"] == "karhutla"
    assert cols["label"]["model"] == "jev-1.13.0" and cols["label"]["issue_from"] == "jev"
    assert cols["label"]["about_government"] == 0.93


def test_low_confidence_issue_falls_back_to_gdelt_hint(fixture_json):
    res = fixture_json("jev_response.json")
    res["answers"]["issue"].update(choice=label.NONE, confidence=0.9)
    _, keys = label.questions(ISSUES)
    cols = label.parse_answer(res, keys, ["unknown-issue", "mbg"], "Anggaran MBG naik lagi")
    assert cols["issue_key"] == "mbg" and cols["label"]["issue_from"] == "gdelt"


def test_search_hint_alone_does_not_tag(fixture_json):
    res = fixture_json("jev_response.json")
    res["answers"]["issue"].update(choice=label.NONE, confidence=0.9)
    _, keys = label.questions(ISSUES)
    for text in ("Harga cabai naik", "Rumbg dan smbg", ""):  # Google found it for mbg; the text says otherwise
        cols = label.parse_answer(res, keys, ["mbg"], text)
        assert cols["issue_key"] is None and cols["label"]["issue_from"] is None


def test_malformed_answer_raises():
    with pytest.raises((KeyError, ValueError)):
        label.parse_answer({"answers": {"stance": {"probabilities": {}}}}, {}, [])


def test_stub_is_flagged_and_never_writes_sentiment():
    qs, keys = label.questions(ISSUES)
    state = label.state_of({"title": "Presiden tinjau kebakaran hutan, bantuan berhasil disalurkan", "outlet": "X"})
    cols = label.parse_answer(label.ask_stub(state, qs, keys), keys, [])
    assert cols["label"]["model"] == "stub"
    assert cols["sentiment"] is None
    assert cols["issue_key"] == "karhutla" and cols["label"]["issue_from"] == "keyword"
    assert cols["stance"] > 0


def test_api_key_comes_from_env_only(monkeypatch):
    monkeypatch.delenv("TYPESAFE_API_KEY", raising=False)
    with pytest.raises(label.NoKey):
        label.api_key()
    monkeypatch.setenv("TYPESAFE_API_KEY", " k ")
    assert label.api_key() == "k"


def test_typesafe_error_never_contains_the_key(monkeypatch):
    monkeypatch.setattr(label.time, "sleep", lambda s: None)
    secret = "ts_live_SECRET123"
    seen = []

    def handler(request):
        seen.append(request.headers["authorization"])
        return httpx.Response(401, text='{"error": "invalid key"}')

    http = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(RuntimeError) as err:
        label.ask_typesafe({"title": "x"}, {}, secret, http)
    assert seen == [f"Bearer {secret}"]
    assert secret not in str(err.value) and "401" in str(err.value)


def test_typesafe_retries_429(monkeypatch, fixture_json):
    monkeypatch.setattr(label.time, "sleep", lambda s: None)
    replies = [httpx.Response(429), httpx.Response(200, json=fixture_json("jev_response.json"))]
    http = httpx.Client(transport=httpx.MockTransport(lambda r: replies.pop(0)))
    res = label.ask_typesafe({"title": "x"}, {}, "k", http)
    assert res["model"] == "jev-1.13.0"


def test_typesafe_402_raises_no_credits():
    http = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(402, text='{"detail": "no credits"}')))
    with pytest.raises(label.NoCredits):
        label.ask_typesafe({"title": "x"}, {}, "k", http)


class FakeCon:
    """Just enough of a psycopg connection for label.run: issues, pending rows, recorded writes."""

    def __init__(self, rows):
        self.rows, self.writes = rows, []

    def execute(self, sql, params=()):
        self.writes.append((sql, params))
        found = ISSUES if "from issues" in sql else self.rows if "from articles" in sql else []
        return type("Cur", (), {"fetchall": lambda _: found})()

    def transaction(self):
        return contextlib.nullcontext()

    def updates(self):
        return [p for s, p in self.writes if s.lstrip().startswith("update articles")]


def _pending():
    def row(i, title, model=None):
        return {"id": i, "title": title, "snippet": "", "outlet": "X", "model": model, "gdelt": []}
    return [row(1, "Warga protes kebakaran hutan"), row(2, "Timnas menang"),
            row(3, "Sudah dilabel fallback", "claude-fallback"), row(4, "Menteri resmikan dapur MBG", "stub")]


def _no_credits(calls):
    def ask(state, qs):
        calls.append(state)
        raise label.NoCredits("TypeSafe menjawab 402: no credits")
    return ask


def test_no_credits_falls_back_to_claude_in_one_batch(monkeypatch):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")
    prompts, calls = [], []

    def claude(prompt):
        prompts.append(prompt)
        return ('Here: [{"i": 0, "level": 1, "gov": true, "issue": "karhutla"},'
                ' {"i": 1, "level": 3, "gov": false, "issue": null}, {"i": 2, "level": 5, "gov": true, "issue": "mbg"}]')

    con = FakeCon(_pending())
    out = label.run(con, ask=_no_credits(calls), claude=claude)
    assert len(calls) == 1 and len(prompts) == 1  # one probe, then one Claude batch
    assert label.STANCE_LEVELS[0] in prompts[0] and "Sudah dilabel fallback" not in prompts[0]
    assert out["model"] == "claude-fallback" and out["rows_out"] == 3 and out["failed"] == 0
    ups = con.updates()
    assert [(u[0], u[2], u[3], u[5]) for u in ups] == [(-1.0, "negatif", "karhutla", 1), (0.0, "netral", None, 2),
                                                       (1.0, "positif", "mbg", 4)]
    assert ups[0][4].obj["model"] == "claude-fallback" and ups[0][4].obj["issue_from"] == "claude"
    assert any("source_status" in s and p[0] == "typesafe" for s, p in con.writes)


def test_claude_failure_falls_back_to_stub(monkeypatch):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")

    def claude(prompt):
        raise RuntimeError("claude CLI tidak ditemukan")

    con = FakeCon(_pending())
    out = label.run(con, ask=_no_credits([]), claude=claude)
    assert out["model"] == "stub" and out["rows_out"] == 3
    assert out["errors"] and "claude" in out["errors"][0]
    first = con.updates()[0]
    assert first[2] is None and first[3] == "karhutla" and first[4].obj["model"] == "stub"


def test_claude_answer_is_parsed_strictly():
    _, keys = label.questions(ISSUES)
    states = [label.state_of({"title": "a"}), label.state_of({"title": "b"})]
    ok = '{"i": 1, "level": 3, "gov": false, "issue": null}'
    for reply in (f"[{ok}]",  # article 0 missing
                  f'[{{"i": 0, "level": 6, "gov": false, "issue": null}}, {ok}]',
                  f'[{{"i": 0, "level": 3.0, "gov": false, "issue": null}}, {ok}]',
                  f'[{{"i": 0, "level": 3, "gov": "ya", "issue": null}}, {ok}]',
                  f'[{{"i": 0, "level": 3, "gov": false, "issue": "x"}}, {ok}]',
                  "tidak bisa"):
        with pytest.raises((KeyError, ValueError)):
            label.ask_claude(states, ISSUES, keys, lambda p, reply=reply: reply)
