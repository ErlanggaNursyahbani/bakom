import contextlib
import json

import pytest

from bakom_pipeline import label

ISSUES = [{"key": "karhutla", "name": "Karhutla"}, {"key": "mbg", "name": "MBG"}]


class FakeCon:
    """social_comments present or not, pending comments, recorded writes. No articles pending."""

    def __init__(self, comments, table=True):
        self.comments, self.table, self.sql = comments, table, []

    def execute(self, sql, params=()):
        self.sql.append((sql, params))
        if "to_regclass" in sql:
            found = [{"ok": self.table}]
        elif "from social_comments" in sql:
            assert self.table, "social_comments dibaca padahal tabelnya belum ada"
            found = self.comments
        else:
            found = ISSUES if "from issues" in sql else []
        return type("Cur", (), {"fetchall": lambda _: found})()

    def transaction(self):
        return contextlib.nullcontext()

    def updates(self):
        return {p[2]: (p[0], p[1].obj) for s, p in self.sql if s.lstrip().startswith("update social_comments")}


def c(i, text, author=None, model=None, issue="karhutla"):
    return {"id": i, "post_id": 10, "platform": "tiktok", "text": text, "author_hash": author or f"u{i}",
            "likes": 0, "issue_key": issue, "post_text": "Asap kian pekat, pemerintah minta warga beradaptasi",
            "model": model}


def pending():
    tmpl = "Dukung pemerintah, Indonesia emas!"
    return [c(1, "Beradaptasi gimana, kami sesak napas tiap hari"), c(2, "Terima kasih BNPB sudah turun langsung"),
            c(3, "🔥🔥"), c(4, tmpl), c(5, tmpl), c(6, tmpl), c(7, "Sudah dilabel claude", model="claude-fallback")]


def jev(cls, probs):
    return {"model": "jev-1.13.0", "answers": {
        "class": {"type": "choice", "choice": cls, "confidence": 0.8},
        "stance": {"type": "score", "probabilities": probs, "confidence": 0.7}}, "usage": {"input_tokens": 50}}


@pytest.mark.parametrize("table", [False, True])
def test_no_table_or_no_rows_is_a_quiet_no_op(monkeypatch, table):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")
    con = FakeCon([], table=table)

    def boom(*a):
        raise AssertionError("tidak boleh memanggil model")

    out = label.run_comments(con, ask=boom, claude=boom)
    assert out == ({} if not table else {"rows_in": 0, "rows_out": 0, "dry_run": False})
    assert len(con.sql) == (1 if not table else 2) and not con.updates()


def test_run_without_table_keeps_the_article_result(monkeypatch):
    monkeypatch.delenv("TYPESAFE_API_KEY", raising=False)
    out = label.run(FakeCon([], table=False))
    assert out["rows_in"] == 0 and "comments" not in out


def test_jev_labels_with_post_and_issue_context_and_rules_skip_the_model(monkeypatch):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")
    states = []

    def ask(state, qs):
        states.append(state)
        assert set(qs) == {"class", "stance"} and set(qs["class"]["criteria"]) == set("PKNIB")
        if "sesak" in state["comment"]:
            return jev("K", {"0": 1.0})
        if "claude" in state["comment"]:
            return jev("I", {"2": 1.0})
        return jev("P", {"4": 0.5, "3": 0.5})

    con = FakeCon(pending())
    out = label.run_comments(con, ask=ask, claude=lambda p: pytest.fail("tanpa fallback"))
    assert len(states) == 3  # 1, 2 and the fallback row 7 (relabelled by Jev); 3-6 by rule
    assert states[0]["post"].startswith("Asap") and states[0]["platform"] == "tiktok" and states[0]["issue"]
    ups = con.updates()
    assert ups[1][0] == -1.0 and ups[1][1]["class"] == "K" and ups[1][1]["model"] == "jev-1.13.0"
    assert ups[2][0] == 0.75 and ups[2][1]["class"] == "P"
    assert ups[3] == (None, {**ups[3][1], "model": "rule", "class": "I", "rule": "empty"})
    assert all(ups[i][1]["class"] == "B" and ups[i][1]["rule"] == "template" and ups[i][0] is None for i in (4, 5, 6))
    assert ups[7][0] is None and ups[7][1]["class"] == "I"
    assert out["rows_out"] == 7 and out["classes"] == {"K": 1, "P": 1, "I": 2, "B": 3}


def test_no_credits_falls_back_to_claude_in_batches(monkeypatch):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")
    probes, prompts = [], []

    def ask(state, qs):
        probes.append(state)
        raise label.NoCredits("TypeSafe menjawab 402")

    def claude(prompt):
        prompts.append(prompt)
        return 'ok [{"i": 0, "class": "K", "level": 1}, {"i": 1, "class": "P", "level": 5}]'

    con = FakeCon(pending())
    out = label.run_comments(con, ask=ask, claude=claude)
    assert len(probes) == 1 and len(prompts) == 1
    assert "sesak napas" in prompts[0] and "Asap kian pekat" in prompts[0] and "Sudah dilabel claude" not in prompts[0]
    ups = con.updates()
    assert ups[1] == (-1.0, {**ups[1][1], "model": "claude-fallback", "class": "K"})
    assert ups[2][0] == 1.0 and 7 not in ups
    assert out["models"] == {"rule": 4, "claude-fallback": 2}
    assert any("source_status" in s and p[0] == "typesafe" for s, p in con.sql)


def test_no_key_uses_claude_and_a_bad_reply_leaves_rows_unlabelled(monkeypatch):
    monkeypatch.delenv("TYPESAFE_API_KEY", raising=False)
    con = FakeCon(pending()[:2])
    out = label.run_comments(con, ask=lambda *a: pytest.fail("tanpa kunci"), claude=lambda p: "maaf, tidak bisa")
    assert out["rows_out"] == 0 and out["errors"] and out["errors"][0].startswith("claude")
    assert not con.updates()


def test_claude_comment_reply_is_parsed_strictly():
    states = [{"comment": "a"}, {"comment": "b"}]
    ok = {"i": 1, "class": "N", "level": 3}
    for bad in ([ok], [{"i": 0, "class": "X", "level": 3}, ok], [{"i": 0, "class": "K", "level": 0}, ok],
                [{"i": 0, "class": "K", "level": 2.0}, ok]):
        with pytest.raises((KeyError, ValueError)):
            label.ask_claude_comments(states, lambda p, bad=bad: json.dumps(bad))


def test_unknown_jev_class_is_a_failure_not_a_label(monkeypatch):
    monkeypatch.setenv("TYPESAFE_API_KEY", "k")
    con = FakeCon([c(1, "Kapan asapnya hilang, pak?")])
    out = label.run_comments(con, ask=lambda s, q: jev("maybe", {"2": 1.0}))
    assert out["failed"] == 1 and not con.updates()


def test_comment_failure_does_not_fail_the_article_step(monkeypatch):
    monkeypatch.delenv("TYPESAFE_API_KEY", raising=False)
    monkeypatch.setattr(label, "run_comments", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("db putus")))
    out = label.run(FakeCon([], table=True))
    assert "db putus" in out["comments"]["error"]
