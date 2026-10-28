"""Daily Brief Lite (26 Okt 2026 reference): the fixture is the contract between the templates and the DB builder."""
import copy
import json
from pathlib import Path

from bakom_pipeline.reports import render

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "reports" / "daily_lite_26okt.json").read_text(encoding="utf-8"))
# Page order of Daily_Brief_Bakom_26Okt2026_Lite_v2.pdf after the cover.
REFERENCE_ORDER = (["lite_ringkasan", "lite_media", "lite_viral_meter", "lite_kuadran", "lite_sentimen"]
                   + ["lite_tabel_isu"] * 3 + ["lite_tabel_ringkas"] + ["lite_isu_kritis"] * 8)


def test_filename():
    assert render.filename("daily_lite", "2026-10-26") == "Daily_Brief_Bakom_26Okt2026_Lite.pdf"


def test_fixture_follows_reference_order():
    assert [p["type"] for p in FIXTURE["pages"]] == REFERENCE_ORDER


def test_render_is_landscape_and_self_contained():
    html = render.render_html("daily_lite", FIXTURE)
    assert html.count('<section class="page') == 18
    assert "size: A4 landscape" in html
    assert "BAKOM RI · Kedeputian I · Daily Brief Lite · Halaman 18" in html
    assert "Data per 26 Okt 2026, 06.15 WIB" in html
    assert "src=\"http" not in html and "url(http" not in html
    assert "PRS (Public Reaction Score): −100 kontra" in html  # quadrant on PRS
    assert "belum terhubung" not in html


def test_without_comment_data_falls_back_to_mas():
    """Apify off or out of credits: no PRS anywhere, the quadrant runs on MAS with a note, PRS cells say so."""
    data = copy.deepcopy(FIXTURE)
    for page in data["pages"]:
        if page["type"] == "lite_kuadran":
            page["axis"] = "mas"
        for item in [page, *page.get("rows", [])]:
            if "prs" in item:
                item["prs"] = None
    html = render.render_html("daily_lite", data)
    assert "MAS (Media Agenda Score): −100 kontra" in html
    assert "data komentar warga untuk PRS belum tersedia" in html
    assert html.count('title="PRS belum terhubung">—') == 10 + 9  # Siaga & Waspada rows, ringkas rows
    assert html.count(">belum terhubung<") == 8  # isu kritis headers


def test_reference_text_fits_the_writer_limits():
    """Every narrative field of the reference fits its length limit, so a rewrite of the same size is kept."""
    from bakom_pipeline.reports import writer

    f = writer.fields(FIXTURE)
    assert len(f) > 100
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []


# ---------------------------------------------------------------------------- DB builder (build_daily_lite.compose, no DB)

def _edition(n_issues=19):
    """A synthetic closed edition: n issues, a few articles and posts each, in the shapes build_common returns."""
    from datetime import date, datetime, timedelta

    from bakom_pipeline.config import WIB

    end = datetime(2026, 10, 26, 7, tzinfo=WIB)
    meta, snaps, rows, posts = {}, [], [], []
    for k in range(n_issues):
        key = f"isu-{k}"
        meta[key] = {"key": key, "name": f"Isu nomor {k}", "short": f"Isu {k}", "kind": "isu",
                     "responsible_kl": ["Kemenkes"] if k % 2 else None}
        vm = 85.0 - 2.5 * k
        snaps.append({"key": key, "vm": vm, "vm_prev": None if k == 3 else vm - 4 + k % 5, "kontra": 20.0 + k,
                      "pro": 30.0, "tier": "tinggi" if vm > 72 else "sedang" if vm >= 55 else "rendah",
                      "level": "Siaga" if k == 1 else "Waspada", "articles": 3, "outlets": 3})
        for j, (sent, stance) in enumerate([("positif", 0.6), ("negatif", -0.8), ("netral", 0.0)]):
            rows.append({"id": 10 * k + j, "title": f"Judul {j} tentang isu {k}", "url": f"https://media{j}.id/{k}",
                         "outlet": f"Media {j}", "published_at": end - timedelta(hours=j + 1), "snippet": "cuplikan",
                         "lang": "id", "sentiment": sent, "stance": stance - k / 40, "issue_key": key, "source": "rss"})
        posts.append({"platform": "tiktok", "url": f"https://tt/{k}", "text": f"unggahan isu {k}", "author_handle": "a",
                      "published_at": end - timedelta(hours=2), "likes": 10 * k, "comments": 0, "shares": 0,
                      "views": 100 * k, "issue_key": key, "hashtags": []})
    pres = [r for r in rows if r["id"] % 10 == 0]
    return {"day": date(2026, 10, 26), "end": end, "start": end - timedelta(hours=24), "meta": meta, "rows": rows,
            "snaps": snaps, "posts": posts, "weights": {"media 0": 0.5, "media 1": 0.3, "media 2": 0.2},
            "formula": "VM = 17,7 + 82,4 × (indeks viral + momentum)", "presiden": pres, "bakom": []}


def _keys(a, b, path=""):
    """Paths where a's dict keys differ from b's (lists: first items)."""
    if isinstance(b, dict) and isinstance(a, dict):
        out = [path] if set(a) != set(b) else []
        return out + [p for k in b if k in a for p in _keys(a[k], b[k], f"{path}.{k}")]
    if isinstance(b, list) and isinstance(a, list) and a and b:
        return _keys(a[0], b[0], path + "[0]")
    return []


def test_builder_matches_the_fixture_contract():
    from bakom_pipeline.reports import build_daily_lite, writer

    data = build_daily_lite.compose(_edition())
    assert data.pop("_sumber")
    assert data.pop("_summary")(data) == data["summary"]  # writer.write recomposes the WhatsApp text
    todo = writer.fields(data)
    writer._strip_ctx(data)  # item grounding for the writer, popped before render
    assert [p["type"] for p in data["pages"]] == REFERENCE_ORDER
    assert _keys(data, FIXTURE) == []
    assert [path for a, b in zip(data["pages"], FIXTURE["pages"]) for path in _keys(a, b, a["type"])] == []
    sentimen = next(p for p in data["pages"] if p["type"] == "lite_sentimen")
    assert [s["social"] for s in sentimen["subjects"]] == [None, None]  # until social tone is labelled
    assert [k for k, v in todo.items() if len(v["asli"]) > v["maks"]] == []
    assert {v["bentuk"] for v in todo.values() if "bentuk" in v} == {"narasumber"}  # empty slots, each with articles


def test_builder_without_prs_runs_the_quadrant_on_headline_stance_and_keeps_prs_out_of_the_text():
    from bakom_pipeline.reports import build_daily_lite

    data = build_daily_lite.compose(_edition())
    quad = next(p for p in data["pages"] if p["type"] == "lite_kuadran")
    assert quad["axis"] == "kontra" and all(isinstance(p["x"], float) for p in quad["points"])
    assert quad["points"][0]["x"] == 30.0 - 20.0  # % pro − % kontra of the snapshot
    rows = [r for p in data["pages"] for r in p.get("rows", [])]
    assert rows and all(r["prs"] is None and r["prs_indicative"] is False for r in rows)
    assert not any("PRS" in t for p in data["pages"] for t in [p["title"], p.get("intinya", ""), *p.get("analisis", [])])
    levels = [r["level"] for r in rows]
    assert levels[1] == "Siaga" and levels[-1] == "Pantau"  # VM 37,5 < 55
    html = render.render_html("daily_lite", data)
    assert html.count('<section class="page') == 18
    assert "Sikap judul berita (% pro − % kontra): −100 kontra" in html and "Media Sosial: belum terhubung" in html
    assert "Selama PRS belum terhubung, Siaga = VM" in html


def test_stance_words_follow_mas():
    from bakom_pipeline.reports.build_daily_lite import _stance

    assert [_stance(v) for v in (None, -30, -10, -9, 9, 10, 30)] == [
        None, "kontra kuat", "cenderung kontra", "berimbang", "berimbang", "cenderung pro", "pro kuat"]


def test_topic_bars_draw_untoned_rows_grey_without_legend():
    from bakom_pipeline.reports import charts

    svg = charts.topic_bars([{"label": "Karhutla", "pct": 19.5, "pos": None, "neu": None, "neg": None}])
    assert "19,5%" in svg and "Positif" not in svg
    assert "Positif" in charts.topic_bars([{"label": "MBG", "pct": 7.6, "pos": 19, "neu": 58, "neg": 23}])


def test_levels_follow_the_reference_rule_and_fall_back_to_kontra_without_prs():
    from bakom_pipeline.reports.build_daily_lite import level

    assert level(68.3, -30.0, None) == "Siaga"  # VM ≥ 60 and PRS ≤ −20
    assert level(79.8, -0.5, None) == "Siaga"  # VM > 72 and PRS negative
    assert level(79.8, 6.8, "Siaga") == "Waspada"  # PRS decides once it exists
    assert level(48.3, -33.1, None) == "Pantau"
    assert level(70.0, None, "Siaga") == "Siaga" and level(70.0, None, "Waspada") == "Waspada"
    assert level(54.9, None, None) == "Pantau" and level(55.0, None, None) == "Waspada"


def test_isu_kritis_by_risk_with_a_strongly_kontra_pantau_issue():
    from bakom_pipeline.reports import build_daily_lite

    ed = _edition()
    ed["snaps"][-1].update(kontra=70.0, pro=10.0)  # VM 40: Pantau, but the headlines are strongly kontra
    data = build_daily_lite.compose(ed)
    data.pop("_summary")
    kritis = [p["headline"].split(":")[0] for p in data["pages"] if p["type"] == "lite_isu_kritis"]
    assert kritis[0] == "Isu nomor 1"  # the Siaga issue first, whatever its VM
    assert kritis[-1] == "Isu nomor 18" and len(kritis) == 8
    page = next(p for p in data["pages"] if p["type"] == "lite_isu_kritis" and p["headline"].startswith("Isu nomor 18"))
    assert "sangat kontra" in page["analisis"][0]


def test_prs_lights_up_levels_quadrant_and_notes():
    from bakom_pipeline.reports import build_daily_lite

    ed = _edition()
    for k, s in enumerate(ed["snaps"]):
        s.update(prs=-25.0 if k == 4 else 5.0, prs_indicative=True, level="Waspada")
    data = build_daily_lite.compose(ed)
    data.pop("_summary")
    rows = [r for p in data["pages"] for r in p.get("rows", [])]
    assert [r["level"] for r in rows].count("Siaga") == 1 and rows[4]["level"] == "Siaga"
    assert all(r["prs_indicative"] for r in rows)
    quad = next(p for p in data["pages"] if p["type"] == "lite_kuadran")
    assert quad["axis"] == "prs" and quad["points"][4]["x"] == -25.0
    assert "Selama PRS belum terhubung" not in json.dumps(data, ensure_ascii=False)
    html = render.render_html("daily_lite", data)
    assert "PRS (Public Reaction Score): −100 kontra" in html


def _comments(ed, per_issue=6, kontra_issue=4):
    """Labelled comments (scores.load_comments shape) on each issue's post: issue 4 all kontra, the rest mixed."""
    out = []
    for k, p in enumerate(ed["posts"]):
        for j in range(per_issue):
            cls = "K" if k == kontra_issue or j % 3 == 0 else "P" if j % 3 == 1 else "N"
            out.append({"id": 100 * k + j, "post_id": k, "text": f"komentar {j}", "likes": j, "issue_key": p["issue_key"],
                        "stance": {"P": 0.7, "K": -0.7, "N": 0.0}[cls], "provenance": {"label": {"class": cls}},
                        "post_text": p["text"], "published_at": p["published_at"]})
    return out


def test_labelled_comments_light_up_prs_levels_quadrant_and_rings():
    from bakom_pipeline.reports import build_daily_lite, scores

    ed = _edition()
    ed["comments"] = _comments(ed)
    ed["comments_presiden"], ed["comments_bakom"] = ed["comments"][:6], []
    data = build_daily_lite.compose(ed)
    summary = data.pop("_summary")(data)
    rows = [r for p in data["pages"] for r in p.get("rows", [])]
    assert all(r["prs"] is not None for r in rows) and all(r["prs_indicative"] for r in rows)  # 6 < 60% of 200
    worst = min(rows, key=lambda r: r["prs"])
    exp = scores.prs(ed["comments"][24:30], [], [a for a in ed["rows"] if a["issue_key"] == "isu-4"])
    assert worst["prs"] == exp["value"] < -20 and worst["level"] == "Siaga"  # VM 75 > 60 and PRS ≤ −20
    quad = next(p for p in data["pages"] if p["type"] == "lite_kuadran")
    assert quad["axis"] == "prs" and min(p["x"] for p in quad["points"]) == worst["prs"]
    media = next(p for p in data["pages"] if p["type"] == "lite_media")
    assert media["panels"][1]["bars"][0]["neg"] is not None and "sikap komentar warga" in media["footnote"]
    sentimen = next(p for p in data["pages"] if p["type"] == "lite_sentimen")
    assert sentimen["subjects"][0]["social"] == {"pos": 33.3, "neg": 33.3} and sentimen["subjects"][1]["social"] is None
    assert "PRS" in summary and "Selama PRS belum terhubung" not in json.dumps(data, ensure_ascii=False)
    html = render.render_html("daily_lite", data)
    assert "PRS (Public Reaction Score): −100 kontra" in html and "Media Sosial: positif" in html


def test_owners_are_never_a_bakom_default():
    from bakom_pipeline.reports import build_daily_lite

    data = build_daily_lite.compose(_edition())
    items = data["pages"][0]["arahan"]["items"]
    assert {tuple(a["owners"]) for a in items} <= {("Kemenkes",), ("—",)}
    assert ("—",) in {tuple(a["owners"]) for a in items}
    kritis = [t for p in data["pages"] if p["type"] == "lite_isu_kritis" for t in p["rekomendasi"]]
    assert not any(t.startswith("Bakom") for t in kritis)


def test_sentiment_guards_a_small_sample_and_does_not_print_headlines():
    from bakom_pipeline.reports import build_daily_lite

    ed = _edition()
    ed["bakom"] = ed["rows"][:1]  # one positive article: would read as 100% positif
    data = build_daily_lite.compose(ed)
    page = next(p for p in data["pages"] if p["type"] == "lite_sentimen")
    pres, bak = page["subjects"]
    assert bak["small"] and bak["n"] == 1 and not pres["small"]
    assert "sampel kecil" in page["title"]
    assert bak["positives"] == ["Isu 0: 1 berita positif menyebut Bakom (Media Online)"]
    assert bak["evidence"]["positif"][0]["judul"] == "Judul 0 tentang isu 0"
    assert not any("Judul" in t for s in page["subjects"] for t in s["positives"] + s["negatives"])
    html = render.render_html("daily_lite", data)
    assert "Sampel kecil: 1 berita, indikatif" in html


def test_social_window_is_48h_with_24h_shares_and_growth():
    from datetime import timedelta

    from bakom_pipeline.reports import build_daily_lite

    ed = _edition()
    end, base = ed["end"], ed["posts"][0]
    ed["posts"] = ([{**base, "issue_key": "isu-2", "published_at": end - timedelta(hours=h)} for h in range(1, 9)]
                   + [{**base, "issue_key": "isu-2", "published_at": end - timedelta(hours=30 + h)} for h in range(3)]
                   + [{**base, "issue_key": "isu-5", "views": 10 ** 6, "published_at": end - timedelta(hours=40)}])
    data = build_daily_lite.compose(ed)
    media = data["pages"][1]
    social = media["panels"][1]
    assert [b["label"] for b in social["bars"]] == ["Isu 2"] and social["bars"][0]["pos"] is None  # no stance yet
    text = " ".join(b["text"] for b in media["side"]["bullets"])
    assert "Isu 2 (+167%)" in text  # 8 posts vs 3 the day before
    assert "Isu 5" in text  # the top video comes from all 48 h
    assert "media sosial 24–26 Okt" in data["cover"]["data_note"]
    assert data["cover"]["data_label"] == "DATA PER 26 OKT 2026, PUKUL 07.00 WIB"


def test_social_bars_are_toned_where_posts_carry_a_stance():
    from bakom_pipeline.reports.build_daily_lite import _tone

    assert _tone([{"stance": 0.6}, {"stance": -0.8}, {"stance": 0.0}, {"stance": None}]) == {"pos": 33, "neu": 33, "neg": 33}
    assert _tone([{}]) == {"pos": None, "neu": None, "neg": None}


def test_whatsapp_summary():
    from bakom_pipeline.reports import build_daily_lite, worker

    data = build_daily_lite.compose(_edition())
    s = worker.summary(data)
    assert s == data["summary"]
    assert "PDF-nya 18 halaman, mencakup 19 isu." in s
    assert "Isu baru dibanding edisi 25 Okt: Isu 3." in s
    assert "Level: Siaga 1, Waspada 12, Pantau 6" in s
    assert "Data per 26 Okt 2026, 07.00 WIB" in s
    assert "\nSiaga\nIsu nomor 1: Viral Meter 82,5 (kemarin 79,5). 3 berita dari 3 media" in s
    for part in ("\nWaspada (teratas)\n", "\nPantau\n", "\nPersepsi\nPresiden: ", "\nArahan utama\n", "PRS (reaksi publik"):
        assert part in s


def test_vm_bars_put_the_value_past_the_previous_tick():
    import re

    from bakom_pipeline.reports import charts

    svg = charts.vm_bars([{"label": "Karhutla & kabut asap", "vm": 68.3, "prev": 79.4}], "25 Okt")
    tick = float(re.search(r'<line x1="([\d.]+)"', svg).group(1))
    value = float(re.search(r'<tspan x="([\d.]+)"[^>]*>68,3', svg).group(1))
    assert value > tick


def test_viral_meter_footnote_does_not_repeat_the_name():
    from bakom_pipeline.reports import build_daily_lite

    for formula, start in (("Viral Meter = 60% indeks viralitas + 40% momentum.", "Viral Meter = 60% indeks"),
                           ("VM = 17,7 + 82,4 × (indeks)", "Viral Meter edisi 26 Okt 2026, 07.00 WIB: VM = 17,7")):
        ed = _edition()
        ed["formula"] = formula
        note = next(p for p in build_daily_lite.compose(ed)["pages"] if p["type"] == "lite_viral_meter")["footnote"]
        assert note.startswith(start) and note.count("Viral Meter") == 1
