"""Peta Pernyataan Pejabat (26 Okt 2026 reference, 16:9): fixture = contract for the DB builder."""
import copy
import json
from datetime import datetime
from pathlib import Path

import pytest

from bakom_pipeline.config import WIB
from bakom_pipeline.reports import build_common as b
from bakom_pipeline.reports import build_pejabat, render, screenshots, writer
from bakom_pipeline.score import DEFAULT_CAL, compute_vm, log_range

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
    v = {"cal": DEFAULT_CAL, "refs": {"share": [0.0138, 0.1204], "reach": [0.031, 0.1769]}, "total": 100, "outlets": 50}
    rows = [_a("x", id=i, outlet=f"o{i % 10}") for i in range(12)]
    vi = 0.5 * log_range(12 / 100, 0.0138, 0.1204) + 0.5 * log_range(10 / 50, 0.031, 0.1769)
    assert build_pejabat.vm_estimate(rows, v) == compute_vm(vi, 50.0, 0.0, DEFAULT_CAL)
    assert build_pejabat.vm_estimate([], v) is None


def test_figures_quote_numbers_and_list_other_values():
    st = [{"who": {"label": "Mendagri"}, "a": _a("Banpres Rp480 miliar untuk 44 kabupaten/kota", id=1, published_at=datetime(2026, 10, 25, tzinfo=WIB))}]
    rows = [st[0]["a"], _a("Total bantuan Rp1,24 triliun", id=2, outlet="Detik")]
    f = {r["angka"]: r for r in build_pejabat.figures(st, rows)}
    assert f["Anggaran / bantuan"]["terbaru"] == "Banpres Rp480 miliar untuk 44 kabupaten/kota"
    assert "Rp1,24 triliun (Detik)" in f["Anggaran / bantuan"]["selisih"]
    assert "Wilayah" in f and f["Wilayah"]["selisih"].startswith("Tidak ada angka lain")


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
