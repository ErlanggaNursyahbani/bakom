"""reports/clusters.py, build_common.py, writer.py (claude CLI mocked, never run), and build_daily / build_media against
bakom_test inside a transaction that is always rolled back (skipped without TEST_DATABASE_URL)."""
import json
import subprocess
from datetime import datetime, timedelta

import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline.config import WIB, env
from bakom_pipeline.reports import build_common as b
from bakom_pipeline.reports import build_daily, build_media, build_media_v2, clusters, screenshots, writer

# ---------------------------------------------------------------------------- clusters

def test_media_cluster_maps_issues_and_splits_bbm_by_keyword():
    assert clusters.media_cluster("karhutla", "Asap pekat")["key"] == "karhutla-bencana"
    assert clusters.media_cluster("hilirisasi-bbm", "Antrean SPBU mengular")["key"] == "bbm-energi"
    assert clusters.media_cluster("hilirisasi-bbm", "Smelter nikel baru")["key"] == "hilirisasi-investasi"
    assert clusters.media_cluster("ckg", "x")["key"] == "layanan-dasar"
    assert clusters.media_cluster(None, "x") is clusters.ISU_LAIN


def test_mbg_cluster_rule_order_and_english():
    assert clusters.mbg_cluster("Ratusan siswa keracunan menu MBG di sekolah")["key"] == "mbg-keracunan-keamanan-pangan"
    assert clusters.mbg_cluster("Kejagung usut motor listrik BGN")["key"] == "mbg-pengawasan-bpk-hukum"
    assert clusters.mbg_cluster("Free meal program: schools report food poisoning")["key"] == "mbg-keracunan-keamanan-pangan"
    assert clusters.mbg_cluster("MBG Prasmanan diuji coba")["key"] == "mbg-prasmanan"
    assert clusters.mbg_cluster("Dapur SPPG baru diresmikan")["key"] == "mbg-sppg-dapur-mitra"
    assert clusters.mbg_cluster("sabbatical") is clusters.MBG_LAIN  # whole words only ("3b" is not inside other words)


# ---------------------------------------------------------------------------- arithmetic

def test_score_and_shares():
    rows = [{"sentiment": s} for s in ["positif"] * 3 + ["netral"] * 5 + ["negatif"] * 2 + [None]]
    c = b.counts(rows)
    assert c == {"pos": 3, "neu": 5, "neg": 2, "n": 11, "labelled": 10}
    assert b.shares(c) == {"pos": 30.0, "neu": 50.0, "neg": 20.0}
    assert b.score(c) == 10 and b.sentiment_label(c) == "Campuran"
    assert b.score(b.counts([])) is None and b.signed(-7) == "−7" and b.fmt(4406, 0) == "4.406" and b.fmt(91.9) == "91,9"


class FakeCon:
    def __init__(self, rows):
        self.rows = rows

    def execute(self, *_):
        return self

    def fetchall(self):
        return self.rows


def test_officials_match_unique_first_or_last_name_only():
    off = b.officials(FakeCon([
        {"slug": "p", "name": "Prabowo Subianto", "position": "Presiden RI", "institution_abbr": "Presiden"},
        {"slug": "a", "name": "Angga Raka Prabowo", "position": "Wamen", "institution_abbr": "Komdigi"},
        {"slug": "k", "name": "Kombes Pol Pipit Subiyanto", "position": "Kasubdit", "institution_abbr": "Polri"}]))
    hits = b.mentions([{"title": "Prabowo resmikan dapur", "snippet": ""},
                       {"title": "Wamen Angga Raka Prabowo bicara", "snippet": ""}], off)
    assert len(hits["p"]) == 1 and len(hits["a"]) == 1  # "Prabowo" alone = the President, the full name = the Wamen
    assert "k" in b.mentions([{"title": "Subiyanto memeriksa", "snippet": ""}], off)



def test_aliases_from_position_current_holders_only():
    assert b.aliases("Menteri Dalam Negeri") == ["Menteri Dalam Negeri", "Mendagri"]
    assert b.aliases("Menteri LH / Kepala BPLH")[:2] == ["Menteri LH", "Menteri Lingkungan Hidup"]
    assert "Gubernur Kalteng" in b.aliases("Gubernur Kalimantan Tengah")
    assert "Wagub DKI" in b.aliases("Wakil Gubernur DKI Jakarta")
    for former_or_vague in ("eks Kepala BNPB", "Kepala Bakom (27 Apr–2 Okt 2026)", "Presiden ke-7 RI", "Presiden RI",
                            "Menteri Keuangan (sebagaimana diberitakan)", "Anggota Komisi IV DPR (PKB)",
                            "Wakil Ketua Komisi IX DPR RI", "Wamen", None):
        assert b.aliases(former_or_vague) == []
    assert b.aliases("Menteri Luar Negeri Malaysia", "negara_lain") == []


ALIAS_ROWS = [
    {"slug": "tito", "name": "Muhammad Tito Karnavian", "position": "Menteri Dalam Negeri", "institution_abbr": "Kemendagri"},
    {"slug": "kris", "name": "Kristomei Sianturi", "position": "Kepala BNPB", "institution_abbr": "BNPB"},
    {"slug": "suh", "name": "Suharyanto", "position": "eks Kepala BNPB", "institution_abbr": "BNPB"},
    {"slug": "zul", "name": "Zulkifli Hasan", "position": "Menko Pangan", "institution_abbr": "Kemenko Pangan"},
    {"slug": "han", "name": "Hanif Faisol Nurofiq", "position": "Wakil Menko Pangan", "institution_abbr": "Kemenko Pangan"},
    {"slug": "lu", "name": "Arrmanatha Nasir", "position": "Menteri Luar Negeri", "institution_abbr": "Kemlu"},
    {"slug": "rudy", "name": "Rudy Mas’ud", "position": "Gubernur Kalimantan Timur", "institution_abbr": "Pemda"},
    {"slug": "x1", "name": "Satu Orang", "position": "Kepala Biro Humas", "institution_abbr": "Kemenkes"},
    {"slug": "x2", "name": "Dua Orang", "position": "Kepala Biro Humas", "institution_abbr": "Kemlu"}]


def test_officials_match_titles_without_false_positives():
    off = b.officials(FakeCon(ALIAS_ROWS))
    hit = lambda title: sorted(k for k, rs in b.mentions([{"title": title, "snippet": ""}], off).items() if rs)
    assert hit("Mendagri: Bantuan Rp1,24 Triliun disalurkan") == ["tito"]
    assert hit("Menko Pangan Siapkan 4 Langkah MBG") == ["zul"]
    assert hit("Wakil Menko Pangan Sebut Manusia Biang Karhutla") == ["han"]  # not the Menko
    assert hit("Kepala BNPB Tinjau Karhutla") == ["kris"]
    assert hit("Mantan Kepala BNPB diperiksa") == []  # a former head, unnamed
    assert hit("Kepala BNPB Suharyanto: Titik api turun") == ["suh"]  # the named former head, not the current one
    assert hit("Menlu Malaysia bertemu Menlu RI di Jakarta") == ["lu"]  # only the RI one
    assert hit("Menlu Malaysia minta maaf") == []
    assert hit("Ajudan Gubernur Kaltim Minta Maaf") == [] and hit("Gubernur Kaltim Pecat Ajudan") == ["rudy"]
    assert hit("Kepala Biro Humas menjelaskan") == []  # a title two officials share names neither
    assert hit("mendagri dan kapolri") == []  # case-sensitive, like names


def test_provinces_and_keywords():
    rows = [{"title": "Keracunan di Sukabumi", "snippet": ""}, {"title": "Banjir di Jakarta", "snippet": ""}]
    assert set(b.provinces(rows)) == {"Jawa Barat", "DKI Jakarta"}
    assert b.keywords([{"title": "Asap karhutla"}, {"title": "Karhutla meluas"}], 3) == ["karhutla"]


# ---------------------------------------------------------------------------- writer

DATA = {"kind": "daily", "cover": {"lede": "Viral Meter tertinggi: Karhutla (83,1)."},
        "pages": [{"type": "ringkasan", "header": {"title": "Karhutla memuncaki Viral Meter"},
                   "summary": "Intinya: 310 berita.", "temuan_kunci": [{"label": "x", "text": "Karhutla 83,1."}],
                   "arahan": {"items": [{"text": "Tanggapi 43 berita negatif."}]}},
                  {"type": "agenda_bukti", "header": {"title": "Bukti"}, "screenshots": [{"items": [{"image": "data:xx"}]}]}]}


def test_fields_lists_only_narrative_paths():
    f = writer.fields(json.loads(json.dumps(DATA)))
    assert set(f) == {"cover.lede", "pages.0.header.title", "pages.0.summary", "pages.0.temuan_kunci.0.text",
                      "pages.0.arahan.items.0.text", "pages.1.header.title"}


def test_number_guard_accepts_indonesian_and_english_forms():
    allowed = writer.allowed_numbers({"vm": 83.1, "n": 4406, "s": "skor −62"})
    assert writer.numbers_ok("Viral Meter 83,1 dari 4.406 berita, skor 62", allowed)
    assert writer.numbers_ok("83.1 and 4,406", allowed)
    assert not writer.numbers_ok("naik 12 poin", allowed)


def _run(stdout):
    return lambda *a, **k: subprocess.CompletedProcess(a, 0, stdout=stdout, stderr="")


def test_write_applies_llm_text_and_drops_invented_numbers(monkeypatch):
    answer = {"pages.0.summary": "Intinya: Karhutla memimpin dengan 310 berita.",
              "pages.0.header.title": "Karhutla naik 25 poin",  # 25 is not in the data
              "pages.1.screenshots": "not a narrative field"}
    calls = []
    monkeypatch.setattr(writer.shutil, "which", lambda _: "/usr/bin/claude")
    monkeypatch.setattr(writer.subprocess, "run", lambda cmd, **k: calls.append((cmd, k)) or _run(
        json.dumps({"result": "```json\n" + json.dumps(answer) + "\n```"}))())
    out = writer.write(json.loads(json.dumps(DATA)))
    assert out["narrative_source"] == "llm"
    assert out["pages"][0]["summary"] == "Intinya: Karhutla memimpin dengan 310 berita."
    assert out["pages"][0]["header"]["title"] == "Karhutla memuncaki Viral Meter"
    assert calls[0][0][:4] == ["claude", "-p", "--output-format", "json"] and "data:xx" not in calls[0][1]["input"]


def test_write_falls_back_without_cli_or_on_failure(monkeypatch):
    monkeypatch.setattr(writer.shutil, "which", lambda _: None)
    assert writer.write(json.loads(json.dumps(DATA)))["narrative_source"] == "template"
    monkeypatch.setattr(writer.shutil, "which", lambda _: "/usr/bin/claude")

    def boom(*a, **k):
        raise subprocess.TimeoutExpired("claude", 1)
    monkeypatch.setattr(writer.subprocess, "run", boom)
    out = writer.write(json.loads(json.dumps(DATA)))
    assert out["narrative_source"] == "template" and out["pages"][0]["summary"] == "Intinya: 310 berita."
    monkeypatch.setattr(writer.subprocess, "run", _run("not json"))
    assert writer.write(json.loads(json.dumps(DATA)))["narrative_source"] == "template"


def test_clean_and_clip_quotes():
    assert b.clean("Mereka berusaha🥹 📽️\n\x07#karhutla") == "Mereka berusaha #karhutla"
    assert b.clip("dua tahun pemerintahan, pada Sidang Kabinet", 30) == "dua tahun pemerintahan, pada…"
    assert b.clip("pendek", 30) == "pendek"


def test_write_uses_sources_and_cuts_overlong_fields(monkeypatch):
    data = json.loads(json.dumps(DATA))
    data["_sumber"] = [{"isu": "Karhutla", "berita": [{"judul": "Asap ganggu 5 bandara", "media": "RRI", "cuplikan": ""}]}]
    long = "Asap mengganggu 5 bandara (RRI). " * 14 + "x" * 100  # limit 480: cut after the 14th sentence
    answer = {"pages.0.summary": long, "pages.0.temuan_kunci.0.text": "Asap ganggu 5 bandara."}
    monkeypatch.setattr(writer.shutil, "which", lambda _: "/usr/bin/claude")
    monkeypatch.setattr(writer.subprocess, "run", lambda cmd, **k: _run(json.dumps({"result": json.dumps(answer)}))())
    out = writer.write(data)
    assert "_sumber" not in out and out["pages"][0]["summary"] == long[:462].strip()
    assert out["pages"][0]["temuan_kunci"][0]["text"] == "Asap ganggu 5 bandara."


def test_write_batches_fields_and_keeps_failed_batch_deterministic(monkeypatch):
    monkeypatch.setattr(writer, "BATCH", 4)  # 6 fields -> 2 calls of 3
    prompts = []

    def run(cmd, input, **k):
        prompts.append(input)
        if len(prompts) == 2:
            raise subprocess.TimeoutExpired("claude", 1)
        return _run(json.dumps({"result": json.dumps({"cover.lede": "Karhutla memimpin (83,1)."})}))()
    monkeypatch.setattr(writer.shutil, "which", lambda _: "/usr/bin/claude")
    monkeypatch.setattr(writer.subprocess, "run", run)
    out = writer.write(json.loads(json.dumps(DATA)))
    assert len(prompts) == 2 and out["cover"]["lede"] == "Karhutla memimpin (83,1)."
    assert out["pages"][1]["header"]["title"] == "Bukti" and out["narrative_source"] == "llm"


ARTS = [{"judul": "Pertamina Tambah Pasokan BBM di 3.679 SPBU", "media": "Kontan", "tanggal": "25 Okt",
         "cuplikan": "Dirut Pertamina Simon Mantiri: “Kami memastikan pasokan BBM tersedia untuk masyarakat.”"}]
GROUNDED = {"kind": "media_v2", "date": "2026-10-26", "cover": {"lede": "Ringkasan."}, "pages": [
    {"type": "berita_kunci", "header": {"title": "Berita kunci"},
     "sections": [{"articles": [{"title": "Pertamina tambah pasokan", "bullets": [], "_ctx": ARTS}]}]},
    {"type": "lite_tabel_isu", "title": "Tabel",
     "rows": [{"isu": "BBM", "ringkasan": "92 berita.", "narasumber": [], "_ctx": ARTS}]},
    {"type": "lite_isu_kritis", "headline": "BBM: Indonesia launches oversight", "analisis": ["Waspada (82,7)."],
     "rekomendasi": ["ESDM: sampaikan data resmi."], "_ctx": ARTS}]}


def test_fields_carry_item_grounding_kind_and_whole_lists():
    f = writer.fields(json.loads(json.dumps(GROUNDED)))
    assert f["pages.0.sections.0.articles.0.bullets"] == {
        "asli": [], "tentang": "Pertamina tambah pasokan", "maks": 300, "jenis": "butir berita", "bentuk": "daftar",
        "butir": 2, "konteks": ARTS}
    assert f["pages.1.rows.0.narasumber"]["bentuk"] == "narasumber"
    kritis = f["pages.2.analisis.0"]
    assert kritis["tentang"] == "BBM: Indonesia launches oversight" and kritis["jenis"] == "analisis" and kritis["konteks"] == ARTS
    assert f["pages.2.rekomendasi.0"]["jenis"] == "arahan" and f["pages.0.header.title"]["jenis"] == "judul"


def test_narasumber_needs_a_verbatim_quote_and_the_name_in_the_same_article():
    ok = writer.narasumber({"name": "Simon Mantiri (Dirut Pertamina)",
                            "quote": "Kami memastikan pasokan BBM tersedia untuk masyarakat."}, ARTS)
    assert ok == {"name": "Simon Mantiri (Dirut Pertamina)", "quote": "Kami memastikan pasokan BBM tersedia untuk masyarakat."}
    assert writer.narasumber({"name": "Simon Mantiri", "quote": "Pasokan BBM dijamin aman sampai akhir tahun."}, ARTS) is None
    assert writer.narasumber({"name": "Bahlil Lahadalia", "quote": "Kami memastikan pasokan BBM tersedia"}, ARTS) is None
    assert writer.narasumber(None, ARTS) is None


def test_schedule_numbers_only_in_arahan():
    allowed = writer.allowed_numbers({"n": 92})
    assert writer.numbers_ok("Senin 26 Okt, sebelum 10.00 WIB", allowed | writer.schedule_numbers("2026-10-26"),
                             schedule=True)
    assert not writer.numbers_ok("puncaknya pukul 23.00 WIB", allowed)
    assert not writer.numbers_ok("tenggat 30 Okt", allowed | writer.schedule_numbers("2026-10-26"), schedule=True)


def test_write_applies_lists_and_narasumber_and_pops_item_grounding(monkeypatch):
    answer = {"pages.0.sections.0.articles.0.bullets": ["Pertamina menambah pasokan di 3.679 SPBU (Kontan).",
                                                        "Pasokan naik 50% (Kontan).", "butir ketiga dibuang"],
              "pages.1.rows.0.narasumber": {"name": "Simon Mantiri (Dirut Pertamina)",
                                            "quote": "Kami memastikan pasokan BBM tersedia untuk masyarakat."},
              "pages.2.rekomendasi.0": "ESDM dan Pertamina, Senin 26 Okt sebelum 10.00 WIB: umumkan stok di 3.679 SPBU.",
              "pages.2.analisis.0": "Pertamina menambah pasokan pukul 08.00 WIB."}  # a time is not a fact source
    prompts = []
    monkeypatch.setattr(writer.shutil, "which", lambda _: "/usr/bin/claude")
    monkeypatch.setattr(writer.subprocess, "run", lambda cmd, input, **k: prompts.append(input) or _run(
        json.dumps({"result": json.dumps(answer)}))())
    out = writer.write(json.loads(json.dumps(GROUNDED)))
    pages = out["pages"]
    assert pages[0]["sections"][0]["articles"][0]["bullets"] == ["Pertamina menambah pasokan di 3.679 SPBU (Kontan)."]
    assert pages[1]["rows"][0]["narasumber"][0]["name"] == "Simon Mantiri (Dirut Pertamina)"
    assert pages[2]["rekomendasi"][0].startswith("ESDM dan Pertamina") and pages[2]["analisis"][0] == "Waspada (82,7)."
    assert "_ctx" not in json.dumps(out) and '"konteks": {"k1": [' in prompts[0]


def test_write_pops_item_grounding_without_claude(monkeypatch):
    monkeypatch.setattr(writer.shutil, "which", lambda _: None)
    out = writer.write(json.loads(json.dumps(GROUNDED)))
    assert out["narrative_source"] == "template" and "_ctx" not in json.dumps(out)


# ---------------------------------------------------------------------------- builders on bakom_test

URL = env("TEST_DATABASE_URL")
DAY = "2030-01-10"
END = datetime(2030, 1, 10, 7, tzinfo=WIB)


@pytest.fixture
def con(monkeypatch):
    if not URL:
        pytest.skip("TEST_DATABASE_URL tidak diset")
    try:
        c = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    monkeypatch.setattr(writer.shutil, "which", lambda _: None)
    monkeypatch.setattr(screenshots, "capture", lambda url, out: None)
    if not c.execute("select 1 from issues where key = 'mbg' and active").fetchone():
        pytest.skip("bakom_test tanpa daftar isu")
    arts = [(f"Ratusan siswa keracunan MBG di Sukabumi {i}", "positif" if i < 2 else "negatif", "mbg", -0.6, i)
            for i in range(6)]
    arts += [(f"Karhutla meluas di Riau {i}", "netral", "karhutla", 0.0, i) for i in range(4)]
    for n, (title, sent, issue, stance, h) in enumerate(arts):
        c.execute("""insert into articles (url, title, outlet, published_at, snippet, lang, sentiment, stance, issue_key,
                                           source, provenance)
                     values (%s, %s, %s, %s, 'Cuplikan berita uji yang cukup panjang untuk butir.', 'id', %s, %s, %s,
                             'pipeline:rss', '{"label": {"model": "jev-test", "about_government": 0.9}}')""",
                  (f"https://uji.example/{n}", title, "Detik" if n % 2 else "Antara", END - timedelta(hours=h + 1),
                   sent, stance, issue))
    c.execute("insert into editions (date, as_of) values (%s, %s) on conflict (date) do nothing", (DAY, END))
    c.execute("""insert into issue_snapshots (edition_date, issue_key, vm, vm_prev, kontra_pct, pro_pct, rank)
                 values (%s, 'mbg', 80.4, 70.0, 66.7, 33.3, 1), (%s, 'karhutla', 60.2, null, null, null, 2)""", (DAY, DAY))
    c.execute("""insert into social_posts (platform, external_id, url, text, author_hash, published_at, likes, views, issue_key, provenance)
                 values ('tiktok', 'uji-1', 'https://tiktok.example/1', 'MBG hari ini', 'uji', %s, 1200, 9000, 'mbg', '{}')""",
              (END - timedelta(hours=2),))
    yield c
    c.rollback()
    c.close()


def _shape(page: dict, fixture_page: dict):
    """Built page has the fixture page's keys (ref_page is fixture-only)."""
    return set(fixture_page) - {"ref_page"} - set(page)


def test_build_daily_counts_from_db_and_matches_fixture_shape(con, fixture_json):
    data = build_daily.build(con, DAY)
    ref = {p["type"]: p for p in fixture_json("reports/daily_20okt.json")["pages"]}
    for p in data["pages"]:
        assert not _shape(p, ref[p["type"]]), p["type"]
    assert data["narrative_source"] == "template" and data["date"] == DAY
    vm = data["pages"][3]["vm_chart"]["items"]
    assert [(i["key"], i["vm"], i["tier"]) for i in vm] == [("mbg", 80.4, "tinggi"), ("karhutla", 60.2, "sedang")]
    mbg = next(p for p in data["pages"] if p["type"] == "agenda_sorotan")["panel"]
    assert mbg["level"] == "Siaga" and mbg["porsi_kontra"] == 67  # VM > 72 and kontra >= 60
    online = data["pages"][1]["sentiment_bars"][0]["items"]
    assert online[0] == {"key": "mbg", "label": "MBG", "pct": 60.0, "pos": 33.3, "neu": 0.0, "neg": 66.7}
    assert data["pages"][1]["sentiment_bars"][1]["items"][0]["pos"] is None  # social tone: pending


@pytest.mark.parametrize("kind", ["media", "mbg"])
def test_build_media_matches_fixture_shape(con, fixture_json, kind):
    data = build_media.build(con, DAY, kind)
    ref = {p["type"]: p for p in fixture_json(f"reports/{kind}_20okt.json")["pages"]}
    assert [p["type"] for p in data["pages"]][:2] == [p["type"] for p in fixture_json(f"reports/{kind}_20okt.json")["pages"]][:2]
    for p in data["pages"]:
        assert not _shape(p, ref[p["type"]]), p["type"]
    klaster = next(p for p in data["pages"] if p["type"] == "analisis_klaster")
    if kind == "mbg":
        assert klaster["clusters"][0]["label"] == "Keracunan & Keamanan Pangan" and klaster["clusters"][0]["score"] == -33
        sebaran = next(p for p in data["pages"] if p["type"] == "sebaran_daerah")
        assert sebaran["chart"]["rows"][0] == {"label": "Jawa Barat", "pos": 2, "neu": 0, "neg": 4}
    assert klaster["total"]["score"] == b.score(b.counts([{"sentiment": "positif"}] * 2 + [{"sentiment": "negatif"}] * 4
                                                         + ([{"sentiment": "netral"}] * 4 if kind == "media" else [])))


def test_build_media_v2_matches_fixture_shape(con, fixture_json):
    data = build_media_v2.build(con, DAY, {})
    ref = {p["type"]: p for p in fixture_json("reports/media_v2_26okt.json")["pages"]}
    for p in data["pages"]:
        assert not _shape(p, ref[p["type"]]), p["type"]
    assert data["date"] == DAY and data["pages"][0]["type"] == "ringkasan_eksekutif"
    klaster = next(p for p in data["pages"] if p["type"] == "analisis_klaster")
    assert all(c["prs"] is None for c in klaster["clusters"])  # no comment data: PRS pending
