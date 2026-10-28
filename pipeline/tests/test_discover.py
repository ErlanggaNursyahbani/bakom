import contextlib
import json
from datetime import UTC, datetime

import psycopg
import pytest

from bakom_pipeline import discover, issues, label
from bakom_pipeline.issues import ISSUES, SEED, load_issues, match_issues, set_issues

AS_OF = datetime(2026, 10, 26, 0, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def _restore_issues():
    saved = {k: dict(v) for k, v in ISSUES.items()}
    yield
    set_issues(saved)


def art(i, title, outlet, gov=0.9, issue_key=None, snippet=""):
    return {"id": i, "title": title, "snippet": snippet, "outlet": outlet, "gov": gov, "issue_key": issue_key,
            "published_at": AS_OF}


KNOWN = {
    "mbg": {"name": "MBG", "short_name": "MBG", "about": "Makan Bergizi Gratis", "active": True, "origin": "seed",
            "keywords": ["makan bergizi gratis", "mbg", "sppg"]},
    "korupsi-hukum": {"name": "Korupsi & Penegakan Hukum", "short_name": "Korupsi & Hukum", "about": "korupsi",
                      "active": True, "origin": "seed", "keywords": ["korupsi", "kpk", "kejagung"]},
    "banjir-lama": {"name": "Banjir Jakarta", "short_name": "Banjir", "about": "banjir", "active": False,
                    "origin": "auto", "keywords": ["banjir jakarta", "tanggul jebol"]},
}

ROWS = [
    art(1, "Polisi Gerebek Kampung Narkoba di Manado", "Detik"),
    art(2, "Polisi Tangkap 3 Pengedar Narkoba di Jakbar", "Kompas"),
    art(3, "Kapolri Bongkar 1 Ton Narkoba di Aceh", "Antara"),
    art(4, "Habiburokhman Apresiasi Kapolri Berantas Narkoba", "Tempo", issue_key="mbg"),
    art(5, "Dapur MBG di Sumenep ditutup", "Detik", issue_key="mbg"),
    art(6, "Timnas Menang 2-0", "Bola", gov=0.1),
    art(7, "Banjir Jakarta, tanggul jebol di Cibinong", "Detik", gov=0.6),
    art(8, "Tanggul jebol lagi, banjir jakarta meluas", "CNN", gov=0.7),
    art(9, "Pemerintah perkuat koordinasi", "Antara"),
]


def test_load_issues_reads_db_keywords_and_keeps_seed():
    rows = [{"key": "narkoba", "name": "Narkoba", "about": "pemberantasan narkoba", "keywords": ["Narkoba ", "sabu"]},
            {"key": "mbg", "name": "MBG", "about": None, "keywords": None}]
    con = type("C", (), {"execute": lambda self, *a: type("R", (), {"fetchall": lambda _: rows})()})()
    load_issues(con)
    assert ISSUES["narkoba"] == {"about": "pemberantasan narkoba", "keywords": ["narkoba", "sabu"]}
    assert ISSUES["mbg"]["keywords"] == SEED["mbg"]["keywords"]  # no keywords in the row: the seed list
    assert match_issues("Polisi sita sabu", {"narkoba", "mbg"}) == ["narkoba"]


def test_load_issues_without_migration_keeps_issues():
    class Old:
        autocommit = True

        def execute(self, *a):
            raise psycopg.errors.UndefinedColumn("column about does not exist")

    before = {k: v["keywords"] for k, v in ISSUES.items()}
    load_issues(Old())
    assert {k: v["keywords"] for k, v in ISSUES.items()} == before


def test_pool_drops_tracked_titles_and_puts_government_first():
    set_issues({k: {"about": v["about"], "keywords": v["keywords"]} for k, v in KNOWN.items()})
    got = discover.pool(discover.unique(ROWS + [art(10, "Polisi Gerebek Kampung Narkoba di Manado", "detik")]),
                        {"mbg", "korupsi-hukum"})
    ids = [r["id"] for r in got]
    assert 5 not in ids  # "MBG" in the title: a tracked issue
    assert 4 in ids  # tagged mbg by the labeller, but no mbg keyword in the title
    assert ids.count(1) == 1 and 10 not in ids  # same title and outlet once
    assert ids[-1] == 6  # not about the government: last


def test_clean_keywords_drops_generic_taken_broad_and_absent():
    texts = [f"{r['title']} {r['snippet']}" for r in ROWS]
    hits = [r["title"] for r in ROWS[:4]]
    got = discover.clean_keywords(["Narkoba", "polisi", "korupsi", "sabu", "pengedar", "ok", "narkoba"], texts, hits,
                                  {"korupsi"})
    # polisi generic, korupsi taken, sabu in no title of the group, "ok" too short, narkoba once
    assert got == ["narkoba", "pengedar"]
    many = texts + ["pengedar"] * 1000  # in > MAX_KEYWORD_SHARE of the window: too broad
    assert discover.clean_keywords(["pengedar"], many, hits, set()) == []


def test_near_by_key_name_and_keywords():
    base = {"key": "x", "name": "Pemberantasan Narkoba", "keywords": ["narkoba"]}
    assert discover.near({**base, "key": "mbg"}, KNOWN) == "mbg"
    assert discover.near({**base, "name": "Korupsi dan Penegakan Hukum"}, KNOWN) == "korupsi-hukum"
    assert discover.near({**base, "keywords": ["kpk", "kejagung", "ott"]}, KNOWN) == "korupsi-hukum"
    assert discover.near(base, KNOWN) is None


def _plan(answers, rows=ROWS, known=KNOWN):
    titles = discover.unique(rows)
    return discover.plan(titles, answers, known, discover.unique(rows))


def test_plan_new_issue_needs_volume_and_outlets():
    ok = {"verdict": "new", "key": "pemberantasan-narkoba", "name": "Pemberantasan Narkoba", "short_name": "Narkoba",
          "about": "penindakan narkoba", "keywords": ["narkoba", "pemerintah"], "responsible_kl": ["Polri", "BNN"],
          "titles": [0, 1, 2, 3]}
    got = _plan([ok])
    assert [p["key"] for p in got["new"]] == ["pemberantasan-narkoba"]
    p = got["new"][0]
    assert p["keywords"] == ["narkoba"] and (p["articles"], p["outlets"]) == (4, 4)
    assert p["responsible_kl"] == ["Polri", "BNN"]
    few = _plan([{**ok, "titles": [0, 1, 2, 3]}], rows=ROWS[:2] + ROWS[4:])
    assert few["new"] == [] and "volume kurang" in few["skipped"][0]["reason"]


def test_plan_rejects_bad_key_and_generic_keywords():
    bad = {"verdict": "new", "key": "Narkoba Besar!", "name": "N", "keywords": ["narkoba"], "titles": [0]}
    generic = {"verdict": "new", "key": "aksi-polisi", "name": "Aksi Polisi", "keywords": ["polisi"], "titles": [0, 1]}
    got = _plan([bad, generic, {"verdict": "skip", "titles": [5]}])
    assert got["new"] == [] and len(got["skipped"]) == 3


def test_plan_existing_and_duplicate_extend_instead_of_creating():
    existing = {"verdict": "existing", "existing_key": "mbg", "keywords": ["dapur", "mbg", "narkoba"], "titles": [4, 3]}
    dup = {"verdict": "new", "key": "korupsi-baru", "name": "Korupsi & Penegakan Hukum", "keywords": ["pengedar"],
           "titles": [1, 2]}
    got = _plan([existing, dup])
    assert got["new"] == []
    assert got["extend"] == {"mbg": ["dapur", "narkoba"], "korupsi-hukum": ["pengedar"]}


def test_plan_revives_retired_auto_issue():
    again = {"verdict": "new", "key": "banjir-cibinong", "name": "Banjir Cibinong", "keywords": ["tanggul jebol"],
             "titles": [6, 7]}
    got = _plan([again])
    assert got["new"] == [] and got["reactivate"] == ["banjir-lama"]


def test_plan_caps_new_issues_per_run(monkeypatch):
    monkeypatch.setattr(discover, "MIN_ARTICLES", 1)
    monkeypatch.setattr(discover, "MIN_OUTLETS", 1)
    monkeypatch.setattr(discover, "MAX_NEW", 1)
    a = {"verdict": "new", "key": "narkoba", "name": "Narkoba", "keywords": ["narkoba"], "titles": [0, 1]}
    b = {"verdict": "new", "key": "timnas", "name": "Timnas", "keywords": ["timnas"], "titles": [5]}
    monkeypatch.setattr(discover, "MIN_GOV_SHARE", 0)
    got = _plan([a, b])
    assert [p["key"] for p in got["new"]] == ["narkoba"]
    assert got["skipped"][-1]["group"] == "timnas"


def test_plan_needs_government_share():
    a = {"verdict": "new", "key": "timnas", "name": "Timnas", "keywords": ["timnas"], "titles": [5]}
    rows = [art(i, f"Timnas menang {i}", f"O{i}", gov=0.1) for i in range(5)]
    got = discover.plan(rows, [{**a, "titles": [0, 1, 2]}], KNOWN, rows)
    assert got["new"] == [] and "bukan isu pemerintah" in got["skipped"][0]["reason"]


def test_retag_untagged_and_moves_only_to_fresh_issue():
    set_issues({**{k: {"about": v["about"], "keywords": v["keywords"]} for k, v in KNOWN.items()},
                "narkoba": {"about": "n", "keywords": ["narkoba"]}})
    active = {"mbg", "korupsi-hukum", "narkoba"}
    got = discover.retag(ROWS, active, {"narkoba"})
    assert (("narkoba", 1, None) in got and ("narkoba", 4, "mbg") in got)
    assert not any(i == 5 for _, i, _ in got)  # its own issue still matches
    assert not any(old for _, _, old in discover.retag(ROWS, active, set()))  # nothing fresh: only untagged rows


class FakeCon:
    """Just enough of a psycopg connection for discover.run."""

    autocommit = True

    def __init__(self, rows, migrated=True):
        self.rows, self.migrated, self.sql = rows, migrated, []

    def execute(self, sql, params=()):
        self.sql.append((sql, params))
        s = " ".join(sql.split())
        if "information_schema" in s:
            found = [{"ok": self.migrated}]
        elif s.startswith("select key, name, about, keywords from issues"):
            found = [{"key": k, "name": v["name"], "about": v["about"], "keywords": v["keywords"]}
                     for k, v in KNOWN.items()]
        elif s.startswith("select key, name, short_name, active"):
            found = [{"key": k, **{f: v[f] for f in ("name", "short_name", "active", "origin")}}
                     for k, v in KNOWN.items()]
        elif "from articles" in s:
            found = self.rows
        elif "select key from issues where active" in s:
            found = [{"key": k} for k, v in KNOWN.items() if v["active"]] + [{"key": "pemberantasan-narkoba"}]
        else:
            found = []
        return type("Cur", (), {"fetchall": lambda _: found, "fetchone": lambda _: (found or [None])[0]})()

    def transaction(self):
        return contextlib.nullcontext()

    def cursor(self):
        con = self

        class Cur:
            def executemany(self, sql, seq):
                con.sql.append((sql, list(seq)))

        return contextlib.nullcontext(Cur())

    def writes(self):
        return [(s, p) for s, p in self.sql if s.lstrip().startswith(("insert", "update"))]


ANSWER = json.dumps([{"verdict": "new", "key": "pemberantasan-narkoba", "name": "Pemberantasan Narkoba",
                      "short_name": "Narkoba", "about": "penindakan narkoba", "keywords": ["narkoba"],
                      "responsible_kl": ["Polri"], "titles": [0, 1, 2, 3]}])


def test_run_dry_run_writes_nothing():
    prompts = []
    con = FakeCon(ROWS)
    out = discover.run(con, AS_OF, dry_run=True, call=lambda p: prompts.append(p) or "ok: " + ANSWER)
    assert con.writes() == []
    assert [p["key"] for p in out["new"]] == ["pemberantasan-narkoba"]
    assert out["tagged"] == {"pemberantasan-narkoba": 4} and out["moved"] == 1
    assert "Kampung Narkoba" in prompts[0] and "- mbg: MBG" in prompts[0]
    assert "pemberantasan-narkoba" not in ISSUES  # the proposal left the matcher as it was


def test_run_writes_issue_tags_and_retires():
    con = FakeCon(ROWS)
    real_load = issues.load_issues

    def load(c):  # after the insert, the DB holds the new issue
        real_load(c)
        ISSUES["pemberantasan-narkoba"] = {"about": "n", "keywords": ["narkoba"]}
        issues._compile()

    discover.load_issues = load
    try:
        out = discover.run(con, AS_OF, call=lambda p: ANSWER)
    finally:
        discover.load_issues = real_load
    sqls = [" ".join(s.split()) for s, _ in con.writes()]
    assert any(s.startswith("insert into issues") and "'auto'" in s for s in sqls)
    tags = next(p for s, p in con.writes() if s.lstrip().startswith("update articles"))
    assert ("pemberantasan-narkoba", 4, "mbg") in tags and ("pemberantasan-narkoba", 1, None) in tags
    assert any("origin = 'auto' and active" in s and "returning key" in s for s in sqls)  # retire, never seed
    assert out["rows_out"] == 1 + 4 and out["moved"] == 1


def test_run_claude_failure_still_tags_and_retires():
    def boom(_):
        raise RuntimeError("claude keluar 1")

    out = discover.run(FakeCon(ROWS), AS_OF, dry_run=True, call=boom)
    assert out["new"] == [] and out["error"].startswith("claude: RuntimeError")


def test_run_needs_migration_to_write():
    out = discover.run(FakeCon(ROWS, migrated=False), AS_OF, call=lambda p: ANSWER)
    assert out["rows_out"] == 0 and "024" in out["skipped"]


def test_label_retag_keeps_keyword_tag_on_jev_row():
    rows = [{"id": 1, "title": "Polisi sita sabu", "snippet": "", "outlet": "X", "issue_key": "narkoba",
             "model": "jev-1.13.0", "issue_from": "keyword", "gdelt": []}]
    issue = {"key": "narkoba", "name": "Narkoba", "about": "n", "keywords": ["sabu"]}

    class Con:
        def execute(self, sql, params=()):
            found = [issue] if "from issues" in sql else rows
            return type("Cur", (), {"fetchall": lambda _: found})()

    assert label.retag(Con(), dry_run=True)["rows_out"] == 0


def test_feed_run_discovers_at_most_every_6_hours(monkeypatch, capsys):
    from bakom_pipeline import cli

    class Con:
        rowcount = 0

        def execute(self, sql, params=()):
            return type("Cur", (), {"fetchone": lambda _: {"ok": True, "id": 1}, "rowcount": 0})()

        def close(self):
            pass

    calls = []
    monkeypatch.setattr(cli.db, "connect", Con)
    monkeypatch.setattr(cli.discover, "run", lambda con: calls.append(con) or {"rows_in": 3, "rows_out": 1})
    monkeypatch.setattr(cli.discover, "recently_ran", lambda con, every: every == cli.DISCOVER_EVERY)
    assert cli.main(["run", "--steps", "discover"]) == 0
    assert calls == [] and "sudah jalan" in capsys.readouterr().out
    monkeypatch.setattr(cli.discover, "recently_ran", lambda con, every: False)
    assert cli.main(["run", "--steps", "discover"]) == 0
    assert len(calls) == 1 and '"rows_out": 1' in capsys.readouterr().out
