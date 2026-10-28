"""reports/build_topik.py without DB or Claude: topic terms (fallback and Claude's, mocked), matching, source
numbering, and the block/page choice on a small in-memory edition (build_common reads monkeypatched)."""
import json
import re
from datetime import datetime, timedelta

import pytest

from bakom_pipeline.config import WIB
from bakom_pipeline.reports import build_common, render, scores, writer
from bakom_pipeline.reports import build_topik as t

END = datetime(2026, 10, 26, 7, tzinfo=WIB)


@pytest.fixture(autouse=True)
def no_claude(monkeypatch):
    monkeypatch.setattr(t.shutil, "which", lambda _: None)


def test_fallback_terms_phrase_acronym_and_tokens():
    f = t.fallback_terms("Makan Bergizi Gratis")
    assert f["phrases"] == ["Makan Bergizi Gratis", "MBG"] and f["short"] == "Makan Bergizi Gratis"
    f = t.fallback_terms("Analisis kebijakan MSCI vs Indonesia: kronologi, aktor, dampak, jaringan")
    assert f["phrases"] == ["MSCI Indonesia", "MSCI"] and f["tokens"] == ["indonesia", "msci"]


def test_matcher_whole_words_acronyms_case_sensitive_two_tokens():
    hit = t.matcher(t.fallback_terms("Makan Bergizi Gratis"))
    assert hit("Dapur MBG diresmikan") and hit("program makan  bergizi gratis")
    assert not hit("MBGX naik") and not hit("mbg kecil")  # acronyms whole word, case-sensitive
    hit = t.matcher({"phrases": [], "tokens": ["kenaikan", "nelayan", "solar"]})
    assert hit("Kenaikan solar bebani nelayan") and not hit("Harga solar naik")  # two of the words


def test_topic_terms_uses_claude_and_falls_back(monkeypatch):
    assert t.topic_terms("Makan Bergizi Gratis")["source"] == "permintaan"  # no claude CLI
    monkeypatch.setattr(t.shutil, "which", lambda _: "/bin/claude")
    seen = {}

    def fake(prompt):
        seen["prompt"] = prompt
        return {"judul": "Program MBG", "kata_kunci": ["Badan Gizi Nasional", "BGN", "x", 7]}
    monkeypatch.setattr(writer, "_claude", fake)
    got = t.topic_terms("Makan Bergizi Gratis")
    assert got == {"short": "Program MBG", "phrases": ["Badan Gizi Nasional", "BGN", "Makan Bergizi Gratis", "MBG"],
                   "tokens": [], "source": "claude"}
    assert seen["prompt"].endswith('"Makan Bergizi Gratis"')  # the request goes in as JSON data, on stdin

    def broken(_):
        raise ValueError("bukan JSON")
    monkeypatch.setattr(writer, "_claude", broken)
    assert t.topic_terms("Makan Bergizi Gratis")["source"] == "permintaan"


def test_refs_number_on_first_use_and_sup():
    r = t.Refs()
    a = {"id": 5, "outlet": "Kompas", "title": "Judul - Kompas", "url": "https://www.kompas.com/" + "x" * 80,
         "published_at": END}
    assert r.n("db", "data") == 1 and r.article(a) == 2 and r.article(a) == 2 and r.n("db", "lagi") == 1
    assert r.items[1]["text"] == "Kompas, “Judul”, 26/10/2026" and r.items[1]["url"].endswith("…")
    assert t.sup(3, None, 1, 3) == "^1,3^"


# ---------------------------------------------------------------------------- build on a fake edition

def _article(i, title, outlet, sentiment, stance, hours, issue="mbg"):
    return {"id": i, "title": title, "url": f"https://{outlet.lower()}.id/{i}", "outlet": outlet,
            "published_at": END - timedelta(hours=hours), "snippet": "", "lang": "id", "sentiment": sentiment,
            "stance": stance, "issue_key": issue, "source": "pipeline:rss", "about_gov": 1.0}


ROWS = [_article(1, "Dapur MBG Cirebon ditutup usai keracunan siswa", "Kompas", "negatif", -0.6, 30),
        _article(2, "Keracunan siswa Cirebon, dapur MBG ditutup sementara", "Detik", "negatif", -0.4, 28),
        _article(3, "BGN perluas MBG ke sekolah rakyat", "Antara", "positif", 0.7, 50),
        _article(4, "Prabowo tinjau dapur MBG di Bekasi", "RRI", "positif", 0.5, 80),
        _article(5, "Anggaran MBG 2027 dibahas DPR", "Kompas", "netral", 0.0, 120),
        _article(6, "Menu MBG prasmanan diuji coba", "Detik", None, None, 150),
        _article(7, "Harga cabai naik di Jakarta", "Kompas", "negatif", -0.2, 20, None)]


@pytest.fixture
def edition(monkeypatch):
    monkeypatch.setattr(build_common, "as_of", lambda con, day: END)
    monkeypatch.setattr(build_common, "articles", lambda con, a, b: [dict(r) for r in ROWS])
    monkeypatch.setattr(build_common, "social", lambda con, a, b: [])
    monkeypatch.setattr(build_common, "issues", lambda con: {"mbg": {"key": "mbg", "name": "MBG", "short": "MBG",
                                                                    "kind": "program", "responsible_kl": ["BGN"]}})
    monkeypatch.setattr(build_common, "officials", lambda con: [
        {"slug": "p", "name": "Prabowo Subianto", "position": "Presiden RI", "institution_abbr": "Presiden",
         "full": build_common._words(["Prabowo Subianto"]), "pattern": build_common._words(["Prabowo Subianto", "Prabowo"])}])
    monkeypatch.setattr(build_common, "institutions", lambda con: [
        {"abbr": "BGN", "name": "Badan Gizi Nasional", "pattern": build_common._words(["BGN", "Badan Gizi Nasional"])}])
    monkeypatch.setattr(build_common, "snapshots", lambda con, day: [
        {"key": "mbg", "vm": 77.7, "vm_prev": 70.0, "tier": "tinggi", "level": "Waspada", "kontra": 31.0, "pro": 40.0}])
    monkeypatch.setattr(scores, "outlet_weights", lambda con, end: {"kompas": 0.4, "detik": 0.3, "antara": 0.2, "rri": 0.1})
    monkeypatch.setattr(scores, "load_comments", lambda con, a, b: None)  # no labelled comments: PRS stays out
    monkeypatch.setattr(scores, "prs_settings", lambda con: dict(scores.PRS_DEFAULTS))


def _blocks(items):
    for x in items:
        yield x
        if x["t"] == "cols":
            for col in x["columns"]:
                yield from _blocks(col)


def test_build_chooses_blocks_from_data_and_numbers_every_source(edition):
    data = t.build(None, "2026-10-26", {"request": "Makan Bergizi Gratis"})
    pages = data["pages"]
    assert pages[0]["type"] == "t_cover" and all(p["type"] == "t_section" for p in pages[1:])
    labels = [p["label"] for p in pages[1:]]
    assert labels == ["KRONOLOGI", "BERITA KUNCI", "SENTIMEN & MAS", "PETA MEDIA", "PEMETAAN AKTOR", "KAITAN ISU",
                      "KESIMPULAN & REKOMENDASI", "METODOLOGI & SUMBER"]  # no posts, no provinces: no such pages
    assert [p["no"] for p in pages[1:]] == [f"{i:02d}" for i in range(1, 9)]
    kinds = {x["t"] for p in pages for x in _blocks(p["blocks"])}
    assert {"kpis", "chart", "bullets", "numbered", "table", "quote", "cards", "sources", "callout"} <= kinds
    sources = pages[-1]["blocks"][-1]
    assert sources["t"] == "sources" and [s["n"] for s in sources["items"]] == list(range(1, len(sources["items"]) + 1))
    text = json.dumps(pages, ensure_ascii=False)
    cited = {int(n) for m in re.findall(r"\^([\d,]+)\^", text) for n in m.split(",")}
    cited |= {int(c[-1]) for p in pages for x in _blocks(p["blocks"]) if x["t"] == "table" and x["columns"][-1] == "Src"
              for c in x["rows"] if c[-1]}
    assert cited == set(range(1, len(sources["items"]) + 1))  # every source cited, every citation listed
    assert "Harga cabai" not in text  # not the topic
    assert data["short_title"] == "Makan Bergizi Gratis" and data["params"] == {"request": "Makan Bergizi Gratis"}
    assert pages[0]["blocks"][0]["items"][0]["value"] == "6 berita"
    f = writer.fields(data)
    assert f and all(len(v["asli"]) <= v["maks"] for v in f.values())  # drafts fit the writer's caps
    html = render.render_html("topik", data)
    assert html.count('<section class="page') == len(pages) and "STRAT4POLICY" not in html
    assert "PRS (Public Reaction Score) belum terhubung" in text


def test_labelled_comments_add_prs_with_its_source(edition, monkeypatch):
    posts = [{"platform": "tiktok", "url": f"https://tt/{i}", "text": f"Makan Bergizi Gratis hari ke-{i}", "author_handle": None,
              "published_at": END - timedelta(hours=i + 1), "likes": 10 * i, "comments": 5, "shares": 0, "views": 100,
              "issue_key": "mbg", "hashtags": []} for i in range(3)]
    comments = [{"id": i, "post_id": i % 3, "text": f"menu hari ini basi {i}", "likes": i, "issue_key": "mbg",
                 "stance": -0.7 if i % 4 else 0.7, "provenance": {"label": {"class": "K" if i % 4 else "P"}},
                 "post_text": f"Makan Bergizi Gratis hari ke-{i % 3}"} for i in range(12)]
    comments.append({**comments[0], "id": 99, "post_text": "Harga cabai naik"})  # not the topic
    monkeypatch.setattr(build_common, "social", lambda con, a, b: posts)
    monkeypatch.setattr(scores, "load_comments", lambda con, a, b: comments)
    data = t.build(None, "2026-10-26", {"request": "Makan Bergizi Gratis"})
    text = json.dumps(data["pages"], ensure_ascii=False)
    assert "komentar C −50,0 (n=12)" in text and "PRS (Public Reaction Score) belum terhubung" not in text
    assert "menu hari ini basi 11" in text and "Komentar warga dengan suka terbanyak" in text
    sources = data["pages"][-1]["blocks"][-1]["items"]
    assert any("komentar valid" in x["text"] for x in sources)
    f = writer.fields(data)
    assert all(len(v["asli"]) <= v["maks"] for v in f.values())
    assert render.render_html("topik", data).count('<section class="page') == len(data["pages"])


def test_build_refuses_thin_or_empty_topics(edition):
    with pytest.raises(ValueError, match="hanya cocok dengan 0 berita"):
        t.build(None, "2026-10-26", {"request": "Kereta cepat Whoosh"})
    with pytest.raises(ValueError, match="kosong"):
        t.build(None, "2026-10-26", {})
