from datetime import timedelta

import pytest

from bakom_pipeline.config import parse_since
from bakom_pipeline.ingest import site_of
from bakom_pipeline.issues import match_issues
from bakom_pipeline.normalize import canonical_url, clean_text, dedupe


@pytest.mark.parametrize("raw, want", [
    ("http://WWW.Detik.com/a/b/?utm_source=x&id=5#top", "https://www.detik.com/a/b?id=5"),
    ("https://example.co.id/berita/amp/", "https://example.co.id/berita"),
    ("https://example.co.id/x?fbclid=1&gclid=2", "https://example.co.id/x"),
    ("https://example.co.id/", "https://example.co.id/"),
    ("ftp://example.co.id/x", None),
    ("", None),
    (None, None),
])
def test_canonical_url(raw, want):
    assert canonical_url(raw) == want


def test_clean_text_drops_markup_handles_emails_and_phones():
    text = "<p>Kata <b>menteri</b> &amp; @warga_biasa, kontak a.b@mail.com atau +62 812-3456-7890.</p>"
    assert clean_text(text) == "Kata menteri & , kontak atau ."


def test_clean_text_truncates_on_word_boundary():
    assert clean_text("satu dua tiga empat", 12) == "satu dua…"


def test_dedupe_keeps_first_and_merges_gdelt_hints():
    a = {"url": "u1", "provenance": {"feed": "x"}}
    b = {"url": "u1", "provenance": {"gdelt_issues": ["mbg"]}}
    c = {"url": "u1", "provenance": {"gdelt_issues": ["karhutla", "mbg"], "gnews_issues": ["ckg"]}}
    d = {"url": "u2", "provenance": {}}
    out = dedupe([a, b, c, d])
    assert [r["url"] for r in out] == ["u1", "u2"]
    assert out[0]["provenance"] == {"feed": "x", "gdelt_issues": ["karhutla", "mbg"], "gnews_issues": ["ckg"]}


@pytest.mark.parametrize("host, want", [
    ("news.detik.com", "detik.com"), ("nasional.kontan.co.id", "kontan.co.id"),
    ("www.kompas.com", "kompas.com"), ("jakartaglobe.id", "jakartaglobe.id"),
])
def test_site_of(host, want):
    assert site_of(host) == want


def test_parse_since():
    assert parse_since("24h") == timedelta(hours=24)
    assert parse_since("3d") == timedelta(days=3)
    assert parse_since("90m") == timedelta(minutes=90)
    for bad in ("", "0h", "1w", "h24"):
        with pytest.raises(ValueError):
            parse_since(bad)


def test_match_issues_whole_words_only():
    assert match_issues("Anggaran MBG naik, BBM aman") == ["hilirisasi-bbm", "mbg"] or \
        set(match_issues("Anggaran MBG naik, BBM aman")) == {"hilirisasi-bbm", "mbg"}
    assert match_issues("rumbbmx dan kpkx") == []
    assert match_issues("Kebakaran hutan di Riau, kabut asap tebal") == ["karhutla"]
    assert match_issues("MBG", keys={"karhutla"}) == []


def test_match_issues_phrases_as_phrases():
    assert match_issues("Program  Makan\nBergizi Gratis") == ["mbg"]  # any whitespace between the words
    assert match_issues("makan gratis bergizi") == []  # not the phrase
    assert match_issues("(KPK) periksa saksi") == ["korupsi-hukum"]


def test_clean_text_repairs_double_escaped_entities():
    from bakom_pipeline.normalize import clean_text

    assert clean_text("Perkuat Kepemimpinan Pelajaramp;nbsp;") == "Perkuat Kepemimpinan Pelajar"
    assert clean_text("KPK,&amp;nbsp;Hercules") == "KPK, Hercules"
    assert clean_text("UMKM &amp; Perhotelan") == "UMKM & Perhotelan"
    assert clean_text("Rp 3,5 M") == "Rp 3,5 M"
