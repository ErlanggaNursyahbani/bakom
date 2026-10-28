"""Peta Pernyataan Pejabat (26 Okt 2026 reference, 16:9): fixture = contract for the DB builder."""
import copy
import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from bakom_pipeline.config import WIB
from bakom_pipeline.reports import build_common as b
from bakom_pipeline.reports import build_pejabat, render, screenshots, writer

DATA = json.loads((Path(__file__).parent / "fixtures" / "reports" / "pejabat_karhutla_26okt.json").read_text(encoding="utf-8"))
REFERENCE_ORDER = (["pj_ringkasan", "pj_perubahan", "pj_vm", "pj_kuadran", "pj_posisi", "pj_daftar"] + ["pj_pernyataan"] * 6
                   + ["pj_komentar", "pj_respons", "pj_komentar", "pj_respons", "pj_klaster", "pj_angka", "pj_divider",
                      "pj_mas", "pj_pts", "pj_arahan", "pj_sumber"])


def test_filename_names_the_issue():
    assert render.filename("pejabat", "2026-10-26", "karhutla") == "Peta_Pernyataan_Pejabat_Karhutla_26Okt2026.pdf"


def test_fixture_follows_reference_order():
    assert [p["type"] for p in DATA["pages"]] == REFERENCE_ORDER
    assert sum(len(p["cards"]) for p in DATA["pages"] if p["type"] == "pj_pernyataan") == 12


def test_renders_24_slides_at_16_9():
    html = render.render_html("pejabat", DATA)
    assert html.count('<section class="page') == 24
    assert "size: 960pt 540pt" in html
    assert "Terbatas - Halaman 24 dari 24" in html
    assert "src=\"http" not in html


def test_statement_card_uses_a_screenshot_when_the_builder_has_one():
    data = copy.deepcopy(DATA)
    data["pages"][6]["cards"][0]["screenshot"] = "data:image/png;base64,AAAA"
    html = render.render_html("pejabat", data)
    assert 'src="data:image/png;base64,AAAA"' in html
    assert html.count('class="crop"') == 11  # the other cards keep the text crop


def _fake_capture(calls, gate=None):
    def capture(url, out, title=None, timeout_ms=None):
        calls.append(url)
        if url.endswith("lambat"):
            gate.wait(5)
        if url.endswith("rusak"):
            raise RuntimeError("chrome mati")
        if url.endswith("paywall"):
            return None
        out.write_bytes(b"jpg")
        return out
    return capture


def test_headline_shots_fall_back_to_the_text_crop_per_card(monkeypatch):
    calls = []
    monkeypatch.setenv("BAKOM_REPORTS_SCREENSHOTS", "1")
    monkeypatch.setattr(screenshots, "capture_headline", _fake_capture(calls))
    items = [("https://a.id/ok", "t"), (None, "redirect Google News"), ("https://a.id/paywall", "t"), ("https://a.id/rusak", "t")]
    assert screenshots.headline_shots(items) == ["data:image/jpeg;base64,anBn", None, None, None]
    assert sorted(calls) == ["https://a.id/ok", "https://a.id/paywall", "https://a.id/rusak"]  # no direct url: not fetched


def test_headline_shots_stop_at_the_time_budget(monkeypatch):
    import threading
    calls, gate = [], threading.Event()
    monkeypatch.setenv("BAKOM_REPORTS_SCREENSHOTS", "1")
    monkeypatch.setattr(screenshots, "capture_headline", _fake_capture(calls, gate))
    try:
        assert screenshots.headline_shots([("https://a.id/lambat", "t"), ("https://a.id/ok", "t")], budget_s=0.3) == \
            [None, "data:image/jpeg;base64,anBn"]
    finally:
        gate.set()


def test_headline_shots_switch_off_without_chrome_or_by_env(monkeypatch):
    calls = []
    monkeypatch.setattr(screenshots, "capture_headline", _fake_capture(calls))
    monkeypatch.setenv("BAKOM_REPORTS_SCREENSHOTS", "0")
    assert screenshots.headline_shots([("https://a.id/ok", "t")]) == [None]
    monkeypatch.delenv("BAKOM_REPORTS_SCREENSHOTS")
    monkeypatch.setattr(screenshots, "CHROME", ("/tidak/ada/chrome",))
    assert not screenshots.enabled() and screenshots.headline_shots([("https://a.id/ok", "t")]) == [None]
    assert calls == []


def test_reference_text_fits_the_writer_limits():
    f = writer.fields(DATA)
    assert len(f) > 80
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []


# ---------------------------------------------------------------------------- DB builder, pure parts (no DB)

def _a(title, snippet="", **kw):
    return {"id": kw.pop("id", 1), "title": title, "snippet": snippet, "outlet": kw.pop("outlet", "Kompas"), **kw}


def test_direction_from_stance_then_sentiment():
    d = build_pejabat.direction
    assert d(_a("x", stance=0.5)) == "Sejalan" and d(_a("x", stance=-0.5)) == "Menekan/berbeda arah"
    assert d(_a("x", stance=0.0, sentiment="positif")) == "Perlu diselaraskan"  # stance wins over sentiment
    assert d(_a("x", stance=None, sentiment="negatif")) == "Menekan/berbeda arah"
    assert d(_a("x", stance=None, sentiment=None)) == "Belum dilabel"


def test_speaker_must_speak_not_just_be_named():
    bnpb = b._words(["BNPB", "Badan Nasional Penanggulangan Bencana"])
    pres = b._words(["Presiden"])
    assert build_pejabat.speaks(_a("BNPB: 17.942 ha belum padam"), bnpb) == 0
    assert build_pejabat.speaks(_a("Api meluas", "Lahan terbakar bertambah, kata Kepala BNPB."), bnpb) is not None
    assert build_pejabat.speaks(_a("Mendagri: Bantuan Presiden Rp1,24 Triliun disalurkan"), pres) is None
    assert build_pejabat.speaks(_a("BNPB Pelajari Laporan Gugurnya Petugas"), bnpb) is None
    tito = b._words(["Muhammad Tito Karnavian"], ["Menteri Dalam Negeri", "Mendagri"])
    assert build_pejabat.speaks(_a("Mendagri: Bantuan Presiden Rp1,24 Triliun disalurkan"), tito) == 0
    assert build_pejabat.speaks(_a("Bantuan Rp1,24 Triliun, Mendagri Minta Keselamatan Jadi Prioritas"), tito) is not None
    assert build_pejabat.speaks(_a("Mendagri Tinjau Lokasi Karhutla"), tito) is None  # named by title, not speaking


def test_vm_estimate_uses_the_score_formula():
    v = {"top": 100}
    rows = [_a("x", id=i, outlet=f"o{i % 10}") for i in range(12)]
    assert build_pejabat.vm_estimate(rows, v) == 55.6  # 100 x ln 13 / ln 101: articles only, against the top issue
    assert build_pejabat.vm_estimate([], v) is None
    assert build_pejabat.vm_estimate(rows, {"top": 0}) is None


def test_figures_quote_numbers_and_list_other_values():
    st = [{"who": {"label": "Mendagri"}, "a": _a("Banpres Rp480 miliar untuk 44 kabupaten/kota", id=1, published_at=datetime(2026, 10, 25, tzinfo=WIB))}]
    rows = [st[0]["a"], _a("Total bantuan Rp1,24 triliun", id=2, outlet="Detik")]
    f = {r["angka"]: r for r in build_pejabat.figures(st, rows)}
    assert f["Anggaran / bantuan"]["terbaru"] == "Rp480 miliar"  # the value, not the whole headline
    assert "Rp1,24 triliun (Detik)" in f["Anggaran / bantuan"]["selisih"]
    assert "Wilayah" in f and f["Wilayah"]["selisih"].startswith("Tidak ada angka lain")


def test_figures_keep_subjects_apart():
    t = datetime(2026, 10, 25, tzinfo=WIB)
    st = [{"who": {"label": "BNPB"}, "a": _a("Bertambah jadi 6 petugas yang gugur", id=1, published_at=t)},
          {"who": {"label": "Kapolri"}, "a": _a("13 korporasi dan 243 orang jadi tersangka", id=2, published_at=t)}]
    rows = [s["a"] for s in st] + [_a("9 relawan gugur saat memadamkan api", id=3, outlet="CNN Indonesia"),
                                   _a("Polisi menetapkan 14 korporasi tersangka", id=4, outlet="Tempo")]
    f = {r["angka"]: r for r in build_pejabat.figures(st, rows)}
    assert f["Korban jiwa"]["terbaru"] == "6 petugas" and "9 relawan (CNN Indonesia)" in f["Korban jiwa"]["selisih"]
    assert f["Tersangka"]["terbaru"] == "243 orang · 13 korporasi" and "14 korporasi (Tempo)" in f["Tersangka"]["selisih"]
    assert "Orang" not in f  # 6 dead and 243 suspects are never one row


def test_one_story_from_several_outlets_is_one_statement():
    t = datetime(2026, 10, 25, tzinfo=WIB)
    items = [{"a": _a(x, id=i, published_at=t)} for i, x in enumerate([
        "Cak Imin dorong pelibatan pesantren untuk cegah karhutla di Kalsel",
        "Cak Imin Dorong Pesantren Jadi Penjaga Hutan dan Pencegah Karhutla",
        "Kepala BNPB Sebut Provinsi Riau Bebas dari Titik Api Karhutla",
        "Karhutla Way Kambas, BNPB Dukung Pemadaman hingga ke Titik Api"])]
    pats = [b._words(["Muhaimin Iskandar", "Cak Imin"]), b._words(["BNPB"], ["Kepala BNPB"])]
    groups = [[it["a"]["id"] for it in g] for g in build_pejabat.stories(items, pats)]
    assert groups == [[0, 1], [2], [3]]  # "titik api" alone does not make Riau and Way Kambas one event


def _ent(key, kind, abbr, rows, prev=()):
    return {"key": key, "kind": kind, "abbr": abbr, "label": key, "name": key, "tag": key[:2], "issue_rows": list(rows),
            "prev_rows": list(prev), "mas": None, "prev_mas": None, "vm": None}


def test_a_kl_statement_is_credited_to_its_named_official():
    a = _a("BNPB minta warga waspada", "Kepala BNPB Kristomei Sianturi meninjau lokasi.", id=7)
    kris = _ent("kristomei-sianturi", "pejabat", "BNPB", [a])
    bnpb = _ent("BNPB", "lembaga", "BNPB", [a])
    pat = {"kristomei-sianturi": b._words(["Kristomei Sianturi"], ["Kepala BNPB"]), "BNPB": b._words(["BNPB"])}
    assert build_pejabat.speaker(a, {"officials": [kris], "insts": [bnpb]}, pat) == (kris, False)
    alone = _ent("BNPB", "lembaga", "BNPB", [a])
    assert build_pejabat.speaker(_a("BNPB minta warga waspada", id=7), {"officials": [], "insts": [alone]}, pat) == (alone, False)
    release = _a("Hotspot turun 1.019 titik", id=8, outlet="Kementerian Kehutanan")
    hut = _ent("Kemenhut", "lembaga", "Kemenhut", [release])
    pat["Kemenhut"] = b._words(["Kemenhut", "Kementerian Kehutanan"])
    assert build_pejabat.speaker(release, {"officials": [], "insts": [hut]}, pat) == (hut, True)


def test_window_runs_from_the_previous_edition():
    end = b.edition_end(b.as_day("2026-10-27"))  # Tuesday
    assert build_pejabat.window_start(end.date(), end, None) == end - timedelta(hours=24)
    monday = b.edition_end(b.as_day("2026-10-26"))
    assert build_pejabat.window_start(monday.date(), monday, None) == monday - timedelta(hours=48)
    prev = {"end": "2026-10-24T19:00:00+07:00"}
    assert build_pejabat.window_start(monday.date(), monday, prev) == datetime(2026, 10, 24, 19, tzinfo=WIB)
    assert build_pejabat.window_start(monday.date(), monday, prev, "2026-10-25T07:00") == datetime(2026, 10, 25, 7, tzinfo=WIB)


def test_changes_count_each_kl_once():
    rows = [_a("x", id=i) for i in range(4)]
    ctx = {"statements": [], "prev": None, "prev_label": "25 Okt", "prev_window": "", "mas": None, "prev_mas": None,
           "issue": {"short": "Karhutla"}, "end": b.edition_end(b.as_day("2026-10-26")), "window": "",
           "officials": [_ent("prabowo-subianto", "pejabat", "Presiden", rows[:1], rows[1:4])],
           "insts": [_ent("Presiden", "lembaga", "Presiden", rows[:3], rows[3:4] + rows[1:2])]}
    page = build_pejabat._perubahan(ctx)
    cols = {c["label"]: [i["title"] for i in c["items"]] for c in page["columns"]}
    assert cols["MENGUAT"] == ["Presiden"] and cols["MEREDA"] == ["Tidak ada"]  # never "Presiden" up and "Presiden RI" down


def test_card_never_repeats_the_outlet_as_its_domain():
    a = _a("Kemenkes bantah narasi", id=1, outlet="Antara", url="https://news.google.com/rss/articles/x",
           published_at=datetime(2026, 10, 25, tzinfo=WIB))
    s = {"no": 101, "who": _ent("Kemenkes", "lembaga", "Kemenkes", [a]), "a": a, "arts": [a], "outlets": ["Antara", "CNBC"],
         "arah": "Perlu diselaraskan", "vm": None, "release": False}
    s["who"].update(label="Kemenkes", name="Kementerian Kesehatan")
    card = build_pejabat._card({}, s)
    assert card["domain"] == "" and card["also"] == "juga CNBC" and card["role"] == "pernyataan lembaga · 25 Okt"


class _Issues:
    def execute(self, *_):
        return iter([{"key": "karhutla", "name": "Karhutla", "short": "Karhutla", "kind": "issue", "responsible_kl": []}])


def test_unknown_or_missing_issue_is_refused():
    with pytest.raises(ValueError, match="tidak dikenal"):
        build_pejabat.build(_Issues(), "2026-10-26", {"issue": "bukan-isu"})
    with pytest.raises(ValueError, match="pilih isu"):
        build_pejabat.build(_Issues(), "2026-10-26", {})


def test_pending_states_render_without_comment_data():
    data = copy.deepcopy(DATA)
    for p in data["pages"]:
        if p["type"] == "pj_komentar":
            p.update(clusters=[], split=None, comments=[], pending="Sumber belum terhubung: komentar")
        elif p["type"] == "pj_respons":
            p.update(tuntutan=[], kontra=[], replies=[], pending="Sumber belum terhubung")
        elif p["type"] == "pj_kuadran":
            p.update(points=[], pending="Sumber belum terhubung: PRS")
        elif p["type"] == "pj_pts":
            for r in p["rows"]:
                r["prs"] = None
    html = render.render_html("pejabat", data)
    assert html.count('<section class="page') == 24
    assert html.count('class="pending"') == 2 + 2 * 2 + 1  # komentar x2, respons tuntutan + kontra x2, kuadran


def test_whatsapp_summary_says_what_changed_and_who_spoke():
    a = _a("Mendagri: Banpres Rp480 miliar", id=1, published_at=datetime(2026, 10, 25, tzinfo=WIB))
    tito = _ent("tito-karnavian", "pejabat", "Kemendagri", [a])
    tito.update(label="Mendagri", name="Muhammad Tito Karnavian")
    s = {"no": 101, "who": tito, "a": a, "arts": [a], "outlets": ["Sindonews"], "arah": "Sejalan", "vm": 24.5, "risk": 7.4}
    ctx = {"statements": [s], "speakers": [tito], "officials": [tito], "insts": [], "carried": [], "prev": None,
           "prev_label": "24 Okt", "prev_window": "", "mas": 8.0, "prev_mas": 4.0, "snap": {"vm": 81.1},
           "issue": {"short": "Karhutla"}, "day": b.as_day("2026-10-26"), "end": b.edition_end(b.as_day("2026-10-26")),
           "window": "24 Okt 07.00–26 Okt 07.00 WIB"}
    text = build_pejabat.whatsapp(ctx, [build_pejabat._perubahan(ctx), build_pejabat._arahan(ctx)])
    assert text.startswith("PETA PERNYATAAN PEJABAT KARHUTLA\nSenin, 26 Oktober 2026 · data per 07.00 WIB")
    assert "Yang berubah dari edisi 24 Okt" in text and "Penutur baru: Mendagri." in text
    assert "Sejalan\n•⁠  ⁠Mendagri (#101): Mendagri: Banpres Rp480 miliar" in text
    assert "kuadran PRS (Public Reaction Score) × Viral Meter: belum terhubung" in text and "Arahan\nMendagri:" in text


class _Officials:
    def execute(self, *_):
        class R(list):
            def fetchall(self):
                return list(self)
        return R([{"slug": "muhaimin-iskandar", "name": "Muhaimin Iskandar", "position": "Menko PM",
                   "institution_abbr": "Kemenko PM", "group": "eksekutif_pusat"},
                  {"slug": "meutya-hafid", "name": "Meutya Hafid", "position": "Menteri Komdigi",
                   "institution_abbr": "Komdigi", "group": "eksekutif_pusat"}])


def test_officials_are_found_by_nickname_and_title():
    o = {x["slug"]: x for x in b.officials(_Officials())}
    assert o["muhaimin-iskandar"]["pattern"].search("Cak Imin dorong pesantren cegah karhutla")
    assert o["meutya-hafid"]["pattern"].search("Menkomdigi buka data penurunan konten")
    assert build_pejabat.short_position("Gubernur Kalimantan Tengah") == "Gubernur Kalteng"


def _lit_edition(monkeypatch, comments):
    """A small closed edition (Menkes speaks, Kapolri named) with labelled comments on a post naming Menkes: the
    builder end to end, comments through monkeypatched scores loaders (no DB)."""
    import re

    from bakom_pipeline.reports import scores

    end = b.edition_end(b.as_day("2026-10-26"))
    art = lambda i, title, stance, outlet="Kompas": _a(title, "", id=i, outlet=outlet, url=f"https://m{i}.id/x",
                                                        published_at=end - timedelta(hours=i + 1), stance=stance,
                                                        sentiment="negatif" if stance < 0 else "positif",
                                                        issue_key="karhutla", source="rss", lang="id")
    rows = [art(1, "Menkes: foto oksigen untuk edukasi", 0.3), art(2, "Kapolri kerahkan 2.000 personel", 0.8, "Detik"),
            art(3, "Warga kritik Menkes soal asap", -0.6, "Tempo")]
    menkes = _ent("bgs", "pejabat", "Kemenkes", rows[::2])
    menkes.update(label="Menteri Kesehatan", name="Budi Gunadi Sadikin", tag="BGS", mas=7.6, vm=100.0)
    kapolri = _ent("sas", "pejabat", "Polri", rows[1:2])
    kapolri.update(label="Kapolri", name="Sigit", tag="SAS", mas=83.3, vm=55.5)
    kemenkes = _ent("Kemenkes", "lembaga", "Kemenkes", rows[::2])
    kemenkes.update(mas=7.6, vm=90.0)
    s = {"no": 101, "who": menkes, "a": rows[0], "arts": [rows[0]], "outlets": ["Kompas"], "arah": "Perlu diselaraskan",
         "vm": 90.0, "risk": 54.0, "release": False}
    ctx = {"day": end.date(), "end": end, "start": end - timedelta(hours=24), "issue": {"key": "karhutla", "name": "Karhutla",
           "short": "Karhutla"}, "now": rows, "rows": rows, "prev_rows": [], "prev": None, "series": 1,
           "posts": [{"platform": "tiktok", "url": "https://tt/1", "text": "Menkes klarifikasi foto oksigen", "author_handle": None,
                      "published_at": end - timedelta(hours=3), "likes": 5, "comments": 41, "shares": 0, "views": 900,
                      "issue_key": "karhutla", "hashtags": []}],
           "snaps": [{"key": "karhutla", "vm": 68.8, "tier": "sedang"}], "snap": {"key": "karhutla", "vm": 68.8, "tier": "sedang"},
           "median_vm": 66.6, "weights": {}, "vm": {"top": 10}, "window": "25 Okt 07.00–26 Okt 07.00 WIB",
           "prev_window": "", "prev_label": "25 Okt", "mas": 10.0, "prev_mas": None, "officials": [menkes, kapolri],
           "insts": [kemenkes], "statements": [s], "speakers": [menkes], "carried": []}
    officials = [{"slug": "bgs", "pattern": re.compile(r"\bMenkes\b")}, {"slug": "sas", "pattern": re.compile(r"\bKapolri\b")}]
    insts = [{"abbr": "Kemenkes", "pattern": re.compile(r"\bKemenkes\b")}]
    monkeypatch.setattr(scores, "load_comments", lambda con, a, z: comments)
    monkeypatch.setattr(scores, "prs_settings", lambda con: dict(scores.PRS_DEFAULTS))
    build_pejabat.reaction(None, ctx, officials, insts)
    monkeypatch.setattr(build_pejabat, "context", lambda con, day, params: ctx)
    monkeypatch.setenv("BAKOM_REPORTS_SCREENSHOTS", "0")
    return build_pejabat.build(None, "2026-10-26", {"issue": "karhutla"})


def _comment(i, cls, text, likes=0):
    return {"id": i, "post_id": 1, "text": text, "likes": likes, "issue_key": "karhutla",
            "stance": {"P": 0.7, "K": -0.7, "N": 0.0}[cls], "provenance": {"label": {"class": cls}},
            "post_text": "Menkes klarifikasi foto oksigen", "published_at": datetime(2026, 10, 25, 16, 23, tzinfo=WIB)}


def test_labelled_comments_light_up_official_prs_quadrant_comment_pages_and_pts(monkeypatch):
    comments = ([_comment(i, "K", f"oksigen buat edukasi katanya {i}", likes=i) for i in range(30)]
                + [_comment(100 + i, "N", "asap makin tebal") for i in range(10)]
                + [_comment(200, "P", "untung ada klarifikasi dari Kemenkes", likes=3)])
    data = _lit_edition(monkeypatch, comments)
    page = {p["type"]: p for p in data["pages"]}
    vm = {r["pejabat"]: r for r in page["pj_vm"]["rows"]}
    menkes = vm["Menteri Kesehatan"]["prs"]
    assert menkes["v"] < -30 and menkes["ind"] is True  # 41 comments (≥30) but 2 headlines (<10): indicative
    assert vm["Kapolri"]["komentar"]["v"] is None and vm["Kapolri"]["prs"]["v"] == 25.0  # C counts 0: 0,2·100 / 0,8 (no labelled posts)
    assert page["pj_kuadran"]["points"] and page["pj_kuadran"]["points"][0]["measured"]
    pos = {r["pejabat"]: r for r in page["pj_posisi"]["rows"]}
    assert pos["Menteri Kesehatan (BGS)"]["kuadran"] == "Krisis Prioritas" and pos["Menteri Kesehatan (BGS)"]["data"] == "terukur"
    assert pos["Kapolri (SAS)"]["data"] == "judul berita saja"
    kom = next(p for p in data["pages"] if p["type"] == "pj_komentar")
    assert kom["clusters"] and kom["split"]["kontra"] == round(100 * 30 / 41, 1) and kom["comments"][0]["likes"] == 29
    assert "untung ada klarifikasi" in kom["pro_quote"]
    pts = {r["pejabat"]: r for r in page["pj_pts"]["rows"]}
    assert pts["Menteri Kesehatan"]["bobot"] == "50%" and pts["Kapolri"]["bobot"] == "0%" and pts["Kapolri"]["pts"] == 83.3
    assert "Krisis Prioritas: Menteri Kesehatan" in data["summary"] and "belum terhubung" not in data["summary"]
    assert data["_edition"]["prs"]["bgs"] == menkes["v"]
    html = render.render_html("pejabat", {k: v for k, v in data.items() if not k.startswith("_")})
    assert "KLUSTER TEMA KOMENTAR" in html and "PRS isu karhutla (topik)" in html


def test_without_comments_the_pages_stay_pending(monkeypatch):
    data = _lit_edition(monkeypatch, None)
    page = {p["type"]: p for p in data["pages"]}
    assert page["pj_kuadran"]["points"] == [] and page["pj_kuadran"]["pending"]
    assert all(r["prs"]["v"] is None for r in page["pj_vm"]["rows"])
    assert [p["clusters"] for p in data["pages"] if p["type"] == "pj_komentar"] == [[], []]
    assert "belum terhubung (komentar warga belum ditarik)" in data["summary"]
    assert data["_edition"]["prs"] == {"issue": None}
