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
