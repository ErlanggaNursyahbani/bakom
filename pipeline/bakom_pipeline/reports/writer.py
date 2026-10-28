"""Narrative pass over a built report: deterministic factual sentences first (written by the builders), then an
optional rewrite by Claude Code headless (`claude -p`, the iMac's Claude Code login; user decision 23 Okt).

One call per 30 fields (in parallel, at most WORKERS at once): every narrative field in FIELDS (titles, ledes, cards,
temuan, arahan, rekomendasi, DO/DON'T, pesan kunci, kontra-narasi, catatan, event labels, tokoh notes) with its length
limit and its kind ("jenis", which picks the writing rule in BRIEF), plus the bullet lists in LISTS (berita kunci:
written fresh from several articles) and the empty narasumber slots in NARASUMBER (a name and a verbatim quote taken
from a snippet). Grounding: data['_sumber'] (top articles per issue or cluster as title, outlet and snippet, plus the
most-liked posts) and, per item, the "_ctx" a builder stored on that card/row/event (build_common.grounding: the
articles behind it, e.g. one day's top stories for a linimasa event); both are popped here so they are never rendered
or stored. The deterministic text is only a draft: Claude rewrites it from the sources in Indonesian.

Guards: a rewritten field with a number absent from the data and the sources is dropped (clock times "10.00 WIB"
and the next days' dates are allowed in arahan, which schedule work); an over-long field is cut at its last full
sentence or dropped; a narasumber quote must appear verbatim in its articles. Without the `claude` CLI, or when a
call fails or times out, those fields keep the deterministic text (narrative_source 'template' when nothing was
rewritten). narrative_source is 'llm' or 'template', the values allowed by generated_reports (migration 021).
"""
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta

log = logging.getLogger(__name__)
TIMEOUT_S = 300  # per call; a call that runs longer leaves its fields deterministic (the report still finishes)
BATCH = 30  # fields per claude call; batches run in parallel (Media v2 ~260 fields -> 9 calls): output-bound, so smaller is faster
WORKERS = 8  # claude processes at once
T = 95  # header.title
TL = 110  # Daily Brief Lite page title
TP = 90  # Peta Pejabat slide title (one line)
# Per page type: narrative field (dotted path, * = every list item) -> max characters. Applies to daily, media, mbg.
FIELDS = {
    "_cover": {"cover.lede": 300},
    "ringkasan": {"header.title": T, "summary": 480, "temuan_kunci.*.text": 290, "arahan.items.*.text": 190},
    "media_monitoring": {"header.title": T, "intro": 260, "bullets.*.text": 250},
    "klaster_topik": {"header.title": T, "columns.*.cards.*.text": 200, "urgent.issues.*.text": 170},
    "potensi_isu": {"header.title": T, "trend_chart.note": 260, "groups.*.issues.*.text": 190},
    "potensi_isu_lanjutan": {"header.title": T, "groups.*.issues.*.text": 190},
    "program_prioritas": {"header.title": T, "reading.*.text": 150, "programs.*.topics.*.label": 48},
    "agenda_sorotan": {"header.title": T, "panel.trend": 60},
    "agenda_strategi": {"header.title": T, "strategi.dos.*.text": 150, "strategi.donts.*.text": 120,
                        "strategi.pesan_kunci.*": 90, "kontra_narasi.targets.*.claim": 60,
                        "kontra_narasi.targets.*.bukti": 110, "kontra_narasi.targets.*.respons": 100},
    "agenda_bukti": {"header.title": T},
    "agenda_usulan": {"header.title": T, "rows.*.angle": 110, "priority_note": 220},
    "arahan_per_isu": {"header.title": T, "intro": 200, "items.*.tujuan": 140, "items.*.pesan_kunci": 170,
                       "items.*.kpi": 130, "items.*.risiko": 150},
    "ringkasan_eksekutif": {"header.title": T, "lede": 480, "temuan_kunci.*.text": 290, "arahan.items.*.text": 190,
                            "arahan.items.*.lead": 30},
    "ringkasan_sentimen": {"header.title": T, "overall.bullets.*": 200},
    "peta_sentimen": {"header.title": T, "intro": 200, "overall.bullets.*": 200, "bullets.*": 200},
    "analisis_klaster": {"header.title": T, "intro": 220, "clusters.*.narasi_positif": 100, "clusters.*.narasi_kritis": 100},
    "berita_kunci": {"header.title": T},
    "linimasa_7hari": {"header.title": T, "note": 260, "triggers.*.text": 190},
    "linimasa_per_klaster": {"header.title": T, "panels.*.annotations.*.text": 34},
    "konteks_30hari": {"header.title": T, "note": 260},
    "peta_tokoh": {"header.title": T, "intro": 200},
    "tokoh_rincian": {"header.title": T, "cards.*.note": 120},
    "peta_kanal_media": {"header.title": T, "callouts.*.text": 200},
    "kanal_media_rincian": {"header.title": T, "jenis.note": 200, "perhatian.bullets.*": 170},
    "percakapan_medsos": {"header.title": T, "lede": 320, "notes.bullets.*": 200},
    "analisis_tambahan": {"header.title": T, "kata_pembingkai.note": 200, "pangsa_suara.bullets.*": 160},
    "sebaran_daerah": {"header.title": T, "bullets.*": 170, "note": 240},
    "pangsa_suara": {"header.title": T, "pangsa_suara.bullets.*": 160, "note": 240},
    "rekomendasi": {"header.title": T, "intro": 200, "cards.*.tujuan": 140, "cards.*.pesan_kunci": 170,
                    "cards.*.kpi": 130, "cards.*.waktu": 40, "cards.*.juru_bicara": 70},
    # Daily Brief Lite (26 Okt reference): the page title sits at page["title"] (long titles shrink to fit, hence TL);
    # limits are the reference's longest texts, so each page stays on one sheet.
    "_cover_daily_lite": {"cover.lede": 400},
    "lite_ringkasan": {"title": TL, "intinya": 480, "temuan.*.text": 260, "arahan.items.*.text": 130,
                       "arahan.items.*.when": 40},
    "lite_media": {"title": TL, "side.lead": 150, "side.bullets.*.text": 230},
    "lite_viral_meter": {"title": TL, "changes.*.text": 170},
    "lite_kuadran": {"title": TL, "posisi.*.text": 230},
    "lite_sentimen": {"title": TL, "subjects.*.positives.*": 110, "subjects.*.negatives.*": 110},
    "lite_tabel_isu": {"title": TL, "rows.*.isu": 75, "rows.*.ringkasan": 350},
    "lite_tabel_ringkas": {"title": TL, "rows.*.ringkasan": 190},
    "lite_isu_kritis": {"headline": 120, "analisis.*": 300, "rekomendasi.*": 200, "dos.*": 150, "donts.*": 120},
    # Peta Pernyataan Pejabat (16:9 slides): the title is one line on the slide (TP); limits ≈ 110% of the reference's
    # longest text. Statement paraphrases and citizen comments are evidence, not narrative: they are never rewritten.
    "_cover_pejabat": {"cover.lede": 350},
    "pj_ringkasan": {"title": TP, "context.text": 370, "points.*.text": 200, "arahan.items.*.text": 100},
    "pj_perubahan": {"title": TP, "columns.*.items.*.text": 100},
    "pj_vm": {"title": TP}, "pj_kuadran": {"title": TP}, "pj_komentar": {"title": TP}, "pj_pts": {"title": TP},
    "pj_posisi": {"title": TP, "rows.*.catatan": 80},
    "pj_daftar": {"title": TP, "rows.*.inti": 100},
    "pj_pernyataan": {"title": TP, "cards.*.positif": 90, "cards.*.negatif": 130, "cards.*.arahan": 130},
    "pj_respons": {"title": TP, "tuntutan.*": 120, "kontra.*.text": 100, "replies.*": 130, "do": 160, "dont": 120, "bingkai": 100},
    "pj_klaster": {"title": TP, "clusters.*.items.*": 90},
    "pj_angka": {"title": TP, "arahan": 180},
    "pj_mas": {"title": TP, "findings.*": 140, "conclusion": 160},
    "pj_arahan": {"title": TP, "rows.*.arahan": 130},
    # Media Summary v2 (26 Okt reference): new page types; shared types use their entries above.
    "tokoh_bulanan": {"header.title": TL, "rows.*.trigger": 110},
    "tokoh_mingguan": {"header.title": TL},
    "tokoh_klaster": {"header.title": TL, "notes.*.text": 260},
    "tokoh_profil": {"header.title": TL, "cards.*.text": 640},
    "tokoh_arahan": {"header.title": TL, "rows.*.kondisi": 120, "rows.*.arahan": 260},
    "tokoh_pts": {"header.title": TL, "lede": 520},
    "medsos_skor": {"header.title": TL, "lede": 520, "viral.text": 200},
    "medsos_lanjutan": {"header.title": TL, "after": 260, "notes.*": 300},
}
# Bullet lists written whole (page type -> pattern of the list -> (max characters per item, items)): the berita kunci
# bullets are synthesized from the article and the other articles on the same story (its "_ctx"), even when the
# builder found no snippet to start from.
LISTS = {"berita_kunci": {"sections.*.articles.*.bullets": (300, 2)}}
# Narasumber slots (page type -> pattern of the list): filled only while empty and only from the item's "_ctx", with
# one {name, quote} whose quote appears verbatim in one of those articles.
NARASUMBER = {"lite_tabel_isu": "rows.*.narasumber"}
NAME_MAX, QUOTE_MAX = 60, 160

BRIEF = """Kamu penulis laporan Kedeputian I Badan Komunikasi Pemerintah RI (Bakom) untuk pimpinan. Tulis setiap teks di
"fields" dalam bahasa Indonesia baku. Per field: "asli" = draf deterministik (angka dan pihaknya benar, tetapi
kalimatnya templat), "jenis" = jenis teks (aturan di bawah), "tentang" = isu/tokoh/hari yang dimaksud, "konteks" =
kunci di "konteks" berisi berita di balik item itu, "maks" = batas karakter. Draf BUKAN pola: tulis ulang dari isi
berita di "konteks" dan "sumber" (isu yang sama dengan "tentang"), lalu pakai angka draf seperlunya.

Yang dicari pembaca: APA YANG TERJADI. Siapa (nama pejabat, K/L, tokoh), berbuat atau berkata apa, angka yang disebut
berita (orang, rupiah, persen, unit, lokasi), dan media mana (dalam kurung). Statistik pipeline (jumlah berita,
persen positif/negatif, Viral Meter, MAS) hanya pelengkap, bukan inti kalimat, kecuali jenis teksnya memang skor.

Per jenis:
- judul: kesimpulan analitis halaman/isu: sebut isu dan peristiwanya, mis. "Pertamina tambah pasokan BBM; antrean
  SPBU masih disorot". Satu kalimat tanpa titik di akhir; boleh dua klausa dipisah titik koma.
- ringkasan: paragraf padat fakta. Kalimat pertama = perkembangan terpenting dengan pelaku dan angkanya; lalu isu
  berikutnya; tutup dengan risiko atau yang belum dijawab pemerintah.
- temuan: satu temuan per butir: isu, apa yang terjadi (pelaku, angka, media), dan artinya bagi pemerintah.
- analisis: butir analisis satu isu. Butir pertama boleh memuat skor (level, Viral Meter, MAS); butir lain berisi
  peristiwa dan pernyataan dari berita (nama, angka, kutipan singkat); butir "Risiko:" menyebut sorotan kritis yang
  bisa membesar.
- ringkasan isu / nama isu: inti peristiwa isu itu ("BBM: Pertamina tambah pasokan dan jam operasional SPBU"),
  bukan statistik jumlah berita.
- butir berita: tepat 2 butir untuk satu berita kunci. Butir 1 = fakta utama berita itu digabung dengan berita lain
  di "konteks" yang membahas hal sama, media dalam kurung: "Survei IPO: 66% puas kinerja Presiden (kumparan); ...".
  Butir 2 = perkembangan terkait, angka lain, atau sisi kritis dari berita lain di "konteks". Jangan menyalin
  judul.
- peristiwa: 2-3 peristiwa terpenting hari itu dari "konteks", dipisah titik koma, mis. "Sidang Kabinet dua tahun;
  103 siswa Cisarua diduga keracunan MBG; Kapolri umumkan 243 tersangka karhutla".
- label: frasa sangat pendek (di bawah "maks") yang menamai peristiwa puncak, tanpa "…".
- catatan tokoh: 2-3 hal yang dilakukan atau dikatakan tokoh itu menurut "konteks", dipisah titik koma.
- narasi: frasa pendek narasi pro atau kritis utama isu, dengan angka bila ada: "Stok BBM aman, Pertalite 16-18
  hari; Pertamina tambah pasokan".
- arahan: dimulai dari siapa yang bertindak (K/L atau pejabat yang ada di data/berita), lalu tindakan konkret yang
  menjawab berita yang sedang ramai (pesan, bukti, kanal). Jangan memakai kalimat generik seperti "siapkan data
  resmi dan juru bicara", "sampaikan data resmi terbaru", atau "jawab N berita negatif". DO/DON'T, pesan kunci,
  tujuan, KPI, dan juru bicara: spesifik untuk isu itu; KPI satu indikator yang bisa dicek.
- waktu: tenggat tindakan yang konkret, mis. "Senin 26 Okt, sebelum 10.00 WIB", "Hari ini", "26–28 Okt", "Update
  harian 10.00 WIB", "≤ 24 jam". Isu paling mendesak lebih awal.
- narasi (lainnya): catatan atau paragraf: tetap berisi fakta dari berita, bukan uraian metode.

Pembaca: Presiden, menteri, pimpinan lembaga, dan staf mereka. Mereka membaca cepat dan bukan analis data.
- Kalimat pendek (paling banyak sekitar 25 kata), kalimat aktif, kata sehari-hari, tanpa emoji dan tanda seru.
  Hindari istilah asing bila ada padanan umum (interaksi, bukan engagement; tren naik, bukan spike).
- Singkatan skor ditulis lengkap pada penyebutan pertama di tiap teks: PRS (Public Reaction Score), MAS (Media
  Agenda Score). Viral Meter tidak disingkat. Singkatan lembaga dan program yang umum (MBG, BPJS, DPR, K/L) boleh.
- Angka selalu dengan satuan atau pembanding (196 unggahan, kemarin 28; Rp31 triliun), bukan angka telanjang.
- Nada unggahan dan komentar media sosial hanya boleh disebut bila "data" memuat skornya (PRS atau persentase
  komentar pro/kontra). Tanpa itu, jangan menyebut unggahan positif/negatif/pro/kontra; boleh menyebut isi
  unggahan, tayangan, dan suka.

Contoh gaya (diparafrasekan dari laporan rujukan; faktanya JANGAN dipakai):
- Ringkasan isu: "Pertamina menambah pasokan, jam operasional SPBU, dan layanan tambahan. Di Kalbar, 68 awak mobil
  tangki ditambah karena Sungai Kapuas surut."
- Analisis: "Kedubes Singapura menyebut kabar kunjungan dua tokoh “disinformasi”; Dino: “100 persen fiktif”.
  Gerindra menyatakan mendalami isu ini."
- Arahan: "Hoaks BPJS dihapus: satu kartu fakta BPJS Kesehatan dan Kemenkes; Komdigi memberi label hoaks."
- Temuan: "Isu pasar naik ke posisi kedua setelah penurunan indeks; karhutla turun ke level sedang karena percakapan
  melambat, tetapi tekanan negara tetangga bertambah."

Aturan keras:
1. Hanya fakta dari "konteks", "sumber", dan "data". Jangan menambah peristiwa, nama, jabatan, atau angka. Bila
   berita tidak cukup, ringkas yang ada; jangan mengarang.
2. Setiap angka yang kamu tulis harus persis ada di "konteks", "sumber", atau "data" (format Indonesia boleh: 91,9
   untuk 91.9; 4.406 untuk 4406). Jangan menghitung angka baru (selisih, kelipatan, pembulatan). Pengecualian hanya
   untuk jenis arahan/waktu: jam "10.00 WIB" dan tanggal beberapa hari ke depan.
3. Semua teks berbahasa Indonesia. Judul atau cuplikan berbahasa Inggris (mis. Antara English, Jakarta Post) TIDAK
   dikutip: terjemahkan dan ringkas isinya. Kutipan judul berbahasa Indonesia atau ucapan pejabat ditulis persis
   dalam tanda kutip “…”, dan pendek saja.
4. Jangan melebihi "maks" karakter. Bila teks berisi "Sumber belum terhubung" atau "belum terhubung", pertahankan
   frasa itu.
5. Pertahankan penanda dalam teks: **tebal** tetap di sekitar frasa kunci, dan nomor sumber ^1,2^ tetap menempel
   pada fakta yang sama.
6. Field "bentuk": "daftar" dijawab dengan larik teks (paling banyak "butir" butir). Field "bentuk": "narasumber"
   dijawab dengan {"name": "Nama (jabatan)", "quote": "ucapan"} hanya bila salah satu berita di "konteks" memuat
   ucapan langsung seseorang (dalam tanda kutip atau "kata X"); quote disalin PERSIS dari cuplikan itu, name sesuai
   berita. Bila tidak ada, jawab null.
Keluaran: HANYA satu objek JSON {"<path>": <teks baru | larik | objek | null>} untuk path di "fields"."""
# Data keys that are drawing detail, not facts for the narrative (left out of the prompt to keep it small).
NOT_FACTS = {"image", "url", "t", "series", "nodes", "edges", "points", "x_ticks", "y_ticks", "icon", "eyebrow", "_ctx"}
_NUM = re.compile(r"\d+(?:[.,]\d+)*")
_CLOCK = re.compile(r"\b\d{1,2}[.:]\d{2}(?=\s*WIB)")
SCHEDULE = {"arahan", "waktu"}  # kinds whose text may set clock times and the next days' dates


# Analisis Topik pages are block lists (templates/topik/_blocks.html.j2), so its fields are found by walking the blocks:
# per block type the text pattern and a cap of about 110% of the reference's longest text. A rewrite may also not grow
# past 110% of its own draft, since the builder sized each page to one sheet. Tables, quotes, chart captions and
# sources are evidence and are never rewritten.
TOPIK_BLOCKS = {"p": ("text", 500), "callout": ("text", 420), "bullets": ("items.*", 330), "numbered": ("items.*", 185),
                "kpis": ("items.*.text", 140), "cards": ("items.*.text", 200), "boxes": ("items.*.items.*", 120)}
TOPIK_PAGE = {"title": 96, "lede": 365}


def _topik_blocks(blocks, prefix: list[str]):
    """(path, cap) for every rewritable text inside a block list, through nested cols."""
    for i, b in enumerate(blocks):
        here = prefix + [str(i)]
        if b.get("t") == "cols":
            for j, col in enumerate(b.get("columns") or []):
                yield from _topik_blocks(col, here + ["columns", str(j)])
        elif b.get("t") in TOPIK_BLOCKS:
            pat, cap = TOPIK_BLOCKS[b["t"]]
            for p in _expand(b, pat.split("."), []):
                yield here + p, cap


def _get(obj, path: list[str]):
    for k in path:
        obj = obj[int(k)] if isinstance(obj, list) else obj[k]
    return obj


def _expand(obj, parts: list[str], prefix: list[str], want=str):
    """Concrete paths for a pattern with '*', only where the value is a non-empty `want` (a str, or a list)."""
    if not parts:
        if isinstance(obj, want) and (obj or want is list):
            yield prefix
        return
    head, rest = parts[0], parts[1:]
    if head == "*":
        if isinstance(obj, list):
            for i, v in enumerate(obj):
                yield from _expand(v, rest, prefix + [str(i)], want)
    elif isinstance(obj, dict) and head in obj:
        yield from _expand(obj[head], rest, prefix + [head], want)
    elif isinstance(obj, list) and head.isdigit() and int(head) < len(obj):
        yield from _expand(obj[int(head)], rest, prefix + [head], want)


ABOUT = ("label", "isu", "cluster", "name", "pejabat", "tokoh", "jabatan", "headline", "tema", "target", "date", "title")


def _about(obj, path: list[str]) -> str | None:
    """Label of the nearest card/issue/cluster/day around a field (what the field is about), the page itself included."""
    best = None
    for k in [None] + path[:-1]:
        if k is not None:
            obj = obj[int(k)] if isinstance(obj, list) else obj[k]
        if isinstance(obj, dict):
            best = next((obj[x] for x in ABOUT if isinstance(obj.get(x), str) and obj[x] and obj[x] != path[-1]), best)
    return best


def _ctx_of(obj, path: list[str]) -> list | None:
    """The innermost "_ctx" (build_common.grounding) on the way to a field."""
    found = None
    for k in path:
        if isinstance(obj, dict) and obj.get("_ctx"):
            found = obj["_ctx"]
        obj = obj[int(k)] if isinstance(obj, list) else obj[k]
    return found


def _jenis(pat: str) -> str:
    """The kind of a field pattern, which picks its rule in BRIEF."""
    segs = [s for s in pat.split(".") if s != "*"]
    last, at = segs[-1], set(segs)
    if last in ("title", "headline"):
        return "judul"
    if last in ("when", "waktu") or (last == "lead" and "arahan" in at):
        return "waktu"
    if at & {"arahan", "rekomendasi", "dos", "donts", "do", "dont", "strategi", "pesan_kunci", "tujuan", "kpi",
             "juru_bicara", "respons", "replies", "bingkai", "kontra_narasi", "angle", "priority_note", "kontra",
             "tuntutan"}:
        return "arahan"
    if at & {"temuan", "temuan_kunci", "findings", "points", "changes"}:
        return "temuan"
    if "analisis" in at:
        return "analisis"
    if "triggers" in at or last == "trigger":
        return "peristiwa"
    if "annotations" in at or last == "label":
        return "label"
    if last in ("narasi_positif", "narasi_kritis"):
        return "narasi"
    if last == "isu":
        return "nama isu"
    if last == "ringkasan":
        return "ringkasan isu"
    if last == "note" and "cards" in at:
        return "catatan tokoh"
    if last in ("lede", "intinya", "summary", "intro") or pat == "context.text":
        return "ringkasan"
    if last == "bullets":
        return "butir berita"
    return "narasi (lainnya)"


# Per report kind: longer limits where that edition's pages carry longer text (about 10% above the reference's
# longest field). Keys: page type -> pattern -> limit; "*" = every page type, "_cover" = the cover.
KIND_LIMITS = {
    "media_v2": {
        "*": {"header.title": 190},
        "_cover": {"cover.lede": 490},
        "ringkasan_eksekutif": {"lede": 1090, "temuan_kunci.*.text": 430},
        "peta_sentimen": {"overall.bullets.*": 245},
        "linimasa_7hari": {"note": 500},
        "peta_tokoh": {"intro": 370},
        "tokoh_bulanan": {"rows.*.trigger": 125},
        "peta_kanal_media": {"callouts.*.text": 275},
        "kanal_media_rincian": {"jenis.note": 245},
        "analisis_tambahan": {"kata_pembingkai.note": 390, "pangsa_suara.bullets.*": 285},
    },
}


def fields(data: dict) -> dict[str, dict]:
    """{'pages.0.summary': {asli, maks, tentang, jenis[, konteks, bentuk, butir]}, ...}: the narrative fields of the
    report; bentuk "daftar"/"narasumber" = the whole list at that path. konteks is the item's "_ctx" list itself
    (write() numbers them for the prompt)."""
    out = {}

    extra = KIND_LIMITS.get(data.get("kind"), {})

    def put(root, p, prefix, **kw):
        ctx = _ctx_of(root, p)
        out[".".join(prefix + p)] = {"asli": _get(root, p), "tentang": _about(root, p), **kw,
                                     **({"konteks": ctx} if ctx else {})}

    def lst(root, p, prefix, **kw):  # a whole list: the answer replaces it
        out[".".join(prefix + p)] = {"asli": _get(root, p), "tentang": _about(root, p + ["*"]), **kw,
                                     "konteks": _ctx_of(root, p)}

    def add(root, pat, limit, prefix, ptype="_cover"):
        limit = max(limit, extra.get(ptype, {}).get(pat, 0), extra.get("*", {}).get(pat, 0) if ptype != "_cover" else 0)
        for p in _expand(root, pat.split("."), []):
            put(root, p, prefix, maks=limit, jenis=_jenis(pat))
    for pat, limit in FIELDS.get(f"_cover_{data.get('kind')}", FIELDS["_cover"]).items():
        add(data, pat, limit, [])
    if data.get("kind") == "topik":
        for n, page in enumerate(data["pages"]):
            spots = [([k], cap) for k, cap in TOPIK_PAGE.items() if isinstance(page.get(k), str) and page[k]]
            for path, cap in spots + list(_topik_blocks(page.get("blocks") or [], ["blocks"])):
                asli = _get(page, path)
                out[".".join(["pages", str(n)] + path)] = {
                    "asli": asli, "maks": min(cap, int(len(asli) * 1.1) + 10), "tentang": page.get("title") or page.get("label"),
                    "jenis": "judul" if path == ["title"] else "ringkasan" if path == ["lede"] else "narasi (lainnya)"}
        return out
    for n, page in enumerate(data["pages"]):
        prefix = ["pages", str(n)]
        for pat, limit in FIELDS.get(page["type"], {}).items():
            add(page, pat, limit, prefix, page["type"])
        for pat, (limit, items) in LISTS.get(page["type"], {}).items():
            for p in _expand(page, pat.split("."), [], list):
                if all(isinstance(x, str) for x in _get(page, p)) and _ctx_of(page, p):
                    lst(page, p, prefix, maks=limit, jenis="butir berita", bentuk="daftar", butir=items)
        if page["type"] in NARASUMBER:
            for p in _expand(page, NARASUMBER[page["type"]].split("."), [], list):
                if not _get(page, p) and _ctx_of(page, p):
                    lst(page, p, prefix, maks=QUOTE_MAX, jenis="narasumber", bentuk="narasumber")
    return out


def _values(tok: str) -> set[float]:
    """A number as written: Indonesian (4.406 / 91,9) and English (4,406 / 91.9) readings."""
    out = set()
    for thousands, decimal in ((".", ","), (",", ".")):
        t = tok.replace(thousands, "").replace(decimal, ".")
        try:
            out.add(round(float(t), 2))
        except ValueError:
            pass
    return out


def allowed_numbers(obj) -> set[float]:
    """Every number in the data (as a value or inside a string), plus its 0/1-decimal roundings."""
    out: set[float] = set()

    def walk(v):
        if isinstance(v, bool) or v is None:
            return
        if isinstance(v, (int, float)):
            out.update({round(float(v), 2), float(round(v)), round(float(v), 1), abs(round(float(v), 2))})
        elif isinstance(v, str):
            for tok in _NUM.findall(v):
                out.update(_values(tok))
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
    walk(obj)
    return out


def schedule_numbers(day: str | None) -> set[float]:
    """What an arahan may add to the data's numbers: the edition day and the next 3 days, and 24/48/72 (jam)."""
    out = {24.0, 48.0, 72.0}
    try:
        d = date.fromisoformat(day or "")
    except ValueError:
        return out
    return out | {float((d + timedelta(days=k)).day) for k in range(4)}


def numbers_ok(text: str, allowed: set[float], schedule: bool = False) -> bool:
    """Every number in text is in allowed; with schedule=True clock times before "WIB" are free."""
    if schedule:
        text = _CLOCK.sub("", text)
    return all(_values(tok) & allowed for tok in _NUM.findall(text))


def _facts(v):
    if isinstance(v, dict):
        return {k: _facts(x) for k, x in v.items() if k not in NOT_FACTS and x is not None}
    if isinstance(v, list):
        return [_facts(x) for x in v]
    return v


def _fit(text: str, limit: int) -> str | None:
    """text within limit, else cut after its last full sentence that fits (None when that leaves under half)."""
    text = text.strip()
    if len(text) <= limit:
        return text
    cut = max((m.end() for m in re.finditer(r"[.;](?=\s)", text[:limit + 1])), default=0)
    return text[:cut].rstrip(";").rstrip() if cut >= limit // 2 else None


def _plain(s: str) -> str:
    """Lowercase text without quote marks, ellipses and repeated spaces (for the verbatim quote check)."""
    return re.sub(r"\s+", " ", re.sub(r"[“”\"'‘’…]|\.\.\.", " ", s)).strip().lower()


def narasumber(answer, articles: list[dict]) -> dict | None:
    """{name, quote} when the quote stands verbatim in one of the articles and the name appears in that same article."""
    if not isinstance(answer, dict):
        return None
    name, quote = str(answer.get("name") or "").strip(), str(answer.get("quote") or "").strip().strip("“”\"' ")
    q = _plain(quote)
    if not name or len(q) < 20 or len(name) > NAME_MAX or len(quote) > QUOTE_MAX:
        return None
    for a in articles:
        t = _plain(f"{a.get('judul', '')} {a.get('cuplikan', '')}")
        if q in t and any(w.lower() in t for w in re.split(r"[\s(),]+", name.split("(")[0]) if len(w) > 2):
            return {"name": name, "quote": quote}
    return None


def _claude(prompt: str) -> dict:
    """Run Claude Code headless and parse its answer as {path: text}. Raises on any failure."""
    model = os.environ.get("BAKOM_REPORT_MODEL") or "sonnet"
    # Outside the repo and without MCP servers: no project CLAUDE.md or tool servers to load into every call.
    proc = subprocess.run(["claude", "-p", "--output-format", "json", "--model", model, "--tools", "",
                           "--strict-mcp-config", "--no-session-persistence"], input=prompt,
                          capture_output=True, text=True, timeout=TIMEOUT_S, check=True, cwd=tempfile.gettempdir())
    result = json.loads(proc.stdout)["result"]
    result = re.sub(r"^```(?:json)?\s*|\s*```$", "", result.strip())
    out = json.loads(result)
    if not isinstance(out, dict):
        raise TypeError("jawaban bukan objek JSON")
    return out


def _set(data: dict, path: str, value) -> None:
    parts = path.split(".")
    parent = _get(data, parts[:-1])
    if isinstance(parent, list):
        parent[int(parts[-1])] = value
    else:
        parent[parts[-1]] = value


def _strip_ctx(v) -> None:
    """Pop every "_ctx" (item grounding) so it is never rendered or stored."""
    if isinstance(v, dict):
        v.pop("_ctx", None)
        for x in v.values():
            _strip_ctx(x)
    elif isinstance(v, list):
        for x in v:
            _strip_ctx(x)


def _prompt(todo: dict, chunk: list[str], sources: list, data: dict) -> str:
    """BRIEF + the chunk's fields, their item grounding (numbered once), the sources and the data. A chunk that
    touches the cover or the first page (the summaries) sees every page; others see the report header and their own
    pages, which keeps the prompt small."""
    konteks, ids, fl = {}, {}, {}
    for p in chunk:
        f = dict(todo[p])
        if "konteks" in f:
            key = ids.setdefault(id(f["konteks"]), f"k{len(ids) + 1}")
            konteks[key] = f["konteks"]
            f["konteks"] = key
        fl[p] = f
    pages = {int(p.split(".")[1]) for p in chunk if p.startswith("pages.")}
    if any(not p.startswith("pages.") for p in chunk) or 0 in pages:
        facts = _facts(data)
    else:
        facts = {**_facts({k: v for k, v in data.items() if k != "pages"}),
                 "pages": {f"pages.{n}": _facts(data["pages"][n]) for n in sorted(pages)}}
    return BRIEF + "\n\n" + json.dumps({"fields": fl, "konteks": konteks, "sumber": sources, "data": facts},
                                       ensure_ascii=False)


def _apply(data: dict, path: str, f: dict, text, allowed: set[float]) -> str | None:
    """Write one answer into data; returns why it was refused (None = applied)."""
    if f.get("bentuk") == "narasumber":
        nara = narasumber(text, f.get("konteks") or [])
        if nara is None:
            return "narasumber tanpa kutipan persis" if text else "tanpa narasumber"
        _set(data, path, [nara])
        return None
    if f.get("bentuk") == "daftar":
        if not isinstance(text, list):
            return "bukan larik"
        items = [x for x in (_fit(t, f["maks"]) for t in text[:f["butir"]] if isinstance(t, str) and t.strip())
                 if x and numbers_ok(x, allowed)]
        if not items:
            return "butir kosong atau angka tidak ada di data"
        _set(data, path, items)
        return None
    if not isinstance(text, str) or not text.strip():
        return "kosong"
    fitted = _fit(text, f["maks"])
    if fitted is None:
        return "terlalu panjang"
    if not numbers_ok(fitted, allowed | (schedule_numbers(data.get("date")) if f["jenis"] in SCHEDULE else set()),
                      schedule=f["jenis"] in SCHEDULE):
        return "angka tidak ada di data"
    _set(data, path, fitted.rstrip(".") if path.endswith(("title", "headline")) else fitted)
    return None


def write(data: dict, on_progress=None) -> dict:
    """Rewrite the narrative fields with Claude Code when available; mark data['narrative_source'].
    on_progress(done, total) is called as each batch returns (the report worker's progress bar)."""
    sources = data.pop("_sumber", None) or []
    compose = data.pop("_summary", None)  # the builder's WhatsApp text, recomposed from the rewritten fields
    data["narrative_source"] = "template"
    todo = fields(data)
    allowed = allowed_numbers(data) | allowed_numbers(sources)  # before _strip_ctx: item grounding counts as source
    if not todo or shutil.which("claude") is None:
        _strip_ctx(data)
        if compose:
            data["summary"] = compose(data)
        if on_progress:
            on_progress(1, 1)
        return data
    paths = list(todo)
    size = -(-len(paths) // -(-len(paths) // BATCH))

    def ask(chunk: list[str]) -> dict:
        try:
            return _claude(_prompt(todo, chunk, sources, data))
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as err:
            log.warning("narasi Claude Code gagal untuk %d field, pakai teks deterministik: %s", len(chunk), err)
            return {}
    chunks = [paths[k:k + size] for k in range(0, len(paths), size)]
    answer = {}
    with ThreadPoolExecutor(min(WORKERS, len(chunks))) as pool:
        for done, fut in enumerate(as_completed([pool.submit(ask, c) for c in chunks]), 1):
            answer.update(fut.result())
            if on_progress:
                on_progress(done, len(chunks))
    applied = dropped = 0
    for path, text in answer.items():
        if path not in todo:
            continue
        why = _apply(data, path, todo[path], text, allowed)
        if why is None:
            applied += 1
        elif text:
            dropped += 1
            log.warning("%s tetap deterministik (%s): %r", path, why, str(text)[:120])
    _strip_ctx(data)
    if compose:
        data["summary"] = compose(data)
    log.info("narasi Claude Code: %d dari %d field ditulis ulang, %d dibuang penjaga", applied, len(todo), dropped)
    if applied:
        data["narrative_source"] = "llm"
    return data
