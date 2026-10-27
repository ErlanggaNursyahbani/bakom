"""Narrative pass over a built report: deterministic factual sentences first (written by the builders), then an
optional rewrite by Claude Code headless (`claude -p`, the iMac's Claude Code login; user decision 23 Okt).

One call per 40 fields (in parallel): every narrative field in FIELDS (titles, ledes, cards, temuan, arahan, rekomendasi, DO/DON'T,
pesan kunci, kontra-narasi, catatan) with its length limit, grounded on data['_sumber'] (top articles per issue or
cluster as title, outlet and snippet, plus the most-liked posts; popped here so it is never rendered or stored) and
the report data. Quotes from posts and article titles are not fields. The number guard drops any rewritten field that
contains a number absent from the data and the sources; an over-long field is cut at its last full sentence or
dropped. Without the `claude` CLI, or when it fails, the report keeps the deterministic text (narrative_source
'template'). narrative_source is 'llm' or 'template', the values allowed by generated_reports (migration 021).
"""
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor, as_completed

log = logging.getLogger(__name__)
TIMEOUT_S = 900
BATCH = 40  # fields per claude call; batches run in parallel (Daily ~180 fields -> 5 calls): output-bound, so smaller is faster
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
    "ringkasan_eksekutif": {"header.title": T, "lede": 480, "temuan_kunci.*.text": 290, "arahan.items.*.text": 190},
    "ringkasan_sentimen": {"header.title": T, "overall.bullets.*": 200},
    "peta_sentimen": {"header.title": T, "intro": 200, "overall.bullets.*": 200, "bullets.*": 200},
    "analisis_klaster": {"header.title": T, "intro": 220},
    "berita_kunci": {"header.title": T},
    "linimasa_7hari": {"header.title": T, "note": 260},
    "linimasa_per_klaster": {"header.title": T},
    "konteks_30hari": {"header.title": T, "note": 260},
    "peta_tokoh": {"header.title": T, "intro": 200},
    "tokoh_rincian": {"header.title": T},
    "peta_kanal_media": {"header.title": T, "callouts.*.text": 200},
    "kanal_media_rincian": {"header.title": T, "jenis.note": 200, "perhatian.bullets.*": 170},
    "percakapan_medsos": {"header.title": T, "lede": 320, "notes.bullets.*": 200},
    "analisis_tambahan": {"header.title": T, "kata_pembingkai.note": 200, "pangsa_suara.bullets.*": 160},
    "sebaran_daerah": {"header.title": T, "bullets.*": 170, "note": 240},
    "pangsa_suara": {"header.title": T, "pangsa_suara.bullets.*": 160, "note": 240},
    "rekomendasi": {"header.title": T, "intro": 200, "cards.*.tujuan": 140, "cards.*.pesan_kunci": 170,
                    "cards.*.kpi": 130},
    # Daily Brief Lite (26 Okt reference): the page title sits at page["title"] (long titles shrink to fit, hence TL);
    # limits are the reference's longest texts, so each page stays on one sheet.
    "_cover_daily_lite": {"cover.lede": 400},
    "lite_ringkasan": {"title": TL, "intinya": 480, "temuan.*.text": 260, "arahan.items.*.text": 130},
    "lite_media": {"title": TL, "side.lead": 150, "side.bullets.*.text": 230},
    "lite_viral_meter": {"title": TL, "changes.*.text": 170},
    "lite_kuadran": {"title": TL, "posisi.*.text": 230},
    "lite_sentimen": {"title": TL, "subjects.*.positives.*": 110, "subjects.*.negatives.*": 110},
    "lite_tabel_isu": {"title": TL, "rows.*.isu": 75, "rows.*.ringkasan": 350},
    "lite_tabel_ringkas": {"title": TL, "rows.*.ringkasan": 190},
    "lite_isu_kritis": {"headline": 120, "analisis.*": 300, "rekomendasi.*": 200},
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
BRIEF = """Kamu penulis laporan Kedeputian I Badan Komunikasi Pemerintah RI (Bakom) untuk pimpinan. Tulis ulang setiap
teks di "fields" (kunci = path, "asli" = teks deterministik, "tentang" = isu/klaster/kartu yang dimaksud, "maks" =
batas karakter) dalam bahasa Indonesia baku: ringkas, analitis, kalimat aktif, tanpa emoji, tanpa tanda seru.

Cara menulis:
- Judul halaman ("header.title") adalah kesimpulan analitis halaman itu, bukan nama bagian: sebut isu dan apa yang
  terjadi. Satu kalimat tanpa titik di akhir; boleh dua klausa dipisah titik koma.
- Kartu, temuan, dan arahan merangkum APA YANG DIBERITAKAN: siapa, berbuat apa, angka yang disebut berita, media
  mana. Ambil dari "sumber" (judul, cuplikan, media per isu/klaster). Statistik pipeline (jumlah berita, persen)
  dipakai seperlunya saja, bukan inti kalimat.
- Arahan, rekomendasi, DO/DON'T, pesan kunci, dan kontra-narasi: konkret, menyebut pesan, pihak (K/L yang ada di
  data), dan kanal; berangkat dari apa yang sedang diberitakan.
- Label topik ("topics.*.label") adalah frasa topik pendek (bukan judul berita yang dipotong), mis. "Antrean BBM
  subsidi di Sulteng" atau "Target investasi Danantara"; tanpa "…".
- Nada unggahan dan komentar media sosial hanya boleh disebut bila "data" memuat skornya (PRS atau persentase
  komentar pro/kontra). Tanpa itu, jangan menyebut unggahan positif/negatif/pro/kontra; boleh menyebut isi
  unggahan, tayangan, dan suka.

Pembaca: Presiden, menteri, pimpinan lembaga, dan staf mereka. Mereka membaca cepat dan bukan analis data.
- Kalimat pendek (paling banyak sekitar 25 kata), satu gagasan per kalimat, kata sehari-hari. Hindari istilah
  asing bila ada padanan umum (interaksi, bukan engagement; tren naik, bukan spike).
- Singkatan skor ditulis lengkap pada penyebutan pertama di tiap teks: PRS (Public Reaction Score), MAS (Media
  Agenda Score). Viral Meter tidak disingkat. Singkatan lembaga dan program yang umum (MBG, BPJS, DPR, K/L) boleh.
- Angka selalu dengan satuan atau pembanding (196 unggahan, kemarin 28; Rp31 triliun), bukan angka telanjang.
- Arahan dan rekomendasi dimulai dari siapa yang bertindak dan kapan, lalu apa yang dilakukan; satu indikator
  keberhasilan yang bisa dicek.

Contoh gaya (diparafrasekan dari laporan rujukan; faktanya JANGAN dipakai):
- Judul: "Media menyorot pasar saham dan capaian program; warganet ramai soal asap dan survei"
- Kartu isu: "Indeks saham mencatat penurunan terdalam sejak 1998 dan rupiah melemah (Detik). Bursa mengeluarkan
  sejumlah saham dari indeks; Menkeu, BI, dan OJK memaparkan kondisi pasar."
- Temuan: "Isu pasar naik ke posisi kedua setelah penurunan indeks; karhutla turun ke level sedang karena percakapan
  melambat, tetapi tekanan negara tetangga bertambah."
- Arahan: "Pesan seragam soal stabilitas pasar dan rupiah: langkah BEI, OJK, BI, dan Danantara."

Aturan keras:
1. Hanya fakta dari "sumber" dan "data". Jangan menambah peristiwa, nama, atau angka.
2. Setiap angka yang kamu tulis harus persis ada di "sumber" atau "data" (format Indonesia boleh: 91,9 untuk 91.9;
   4.406 untuk 4406). Jangan menghitung angka baru (selisih, kelipatan, pembulatan).
3. Jangan mengubah kutipan judul atau unggahan bila mengutip; kutipan ditulis dalam tanda kutip “…”.
4. Jangan melebihi "maks" karakter. Bila teks berisi "Sumber belum terhubung", pertahankan frasa itu.
5. Pertahankan penanda dalam teks: **tebal** tetap di sekitar frasa kunci, dan nomor sumber ^1,2^ tetap menempel
   pada fakta yang sama.
Keluaran: HANYA satu objek JSON {"<path>": "<teks baru>"} untuk path di "fields"."""
# Data keys that are drawing detail, not facts for the narrative (left out of the prompt to keep it small).
NOT_FACTS = {"image", "url", "t", "series", "nodes", "edges", "points", "x_ticks", "y_ticks", "icon", "eyebrow"}
_NUM = re.compile(r"\d+(?:[.,]\d+)*")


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


def _expand(obj, parts: list[str], prefix: list[str]):
    """Concrete paths for a pattern with '*', only where the value is a non-empty string."""
    if not parts:
        if isinstance(obj, str) and obj:
            yield prefix
        return
    head, rest = parts[0], parts[1:]
    if head == "*":
        if isinstance(obj, list):
            for i, v in enumerate(obj):
                yield from _expand(v, rest, prefix + [str(i)])
    elif isinstance(obj, dict) and head in obj:
        yield from _expand(obj[head], rest, prefix + [head])
    elif isinstance(obj, list) and head.isdigit() and int(head) < len(obj):
        yield from _expand(obj[int(head)], rest, prefix + [head])


def _about(obj, path: list[str]) -> str | None:
    """Label of the nearest card/issue/cluster around a field (what the field is about)."""
    best = None
    for k in path[:-1]:
        obj = obj[int(k)] if isinstance(obj, list) else obj[k]
        if isinstance(obj, dict):
            best = next((obj[x] for x in ("label", "title", "cluster", "tema", "target") if isinstance(obj.get(x), str)), best)
    return best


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
    """{'pages.0.summary': {asli, maks, tentang}, ...}: the narrative fields of the report."""
    out = {}

    extra = KIND_LIMITS.get(data.get("kind"), {})

    def add(root, pat, limit, prefix, ptype="_cover"):
        limit = max(limit, extra.get(ptype, {}).get(pat, 0), extra.get("*", {}).get(pat, 0) if ptype != "_cover" else 0)
        for p in _expand(root, pat.split("."), []):
            out[".".join(prefix + p)] = {"asli": _get(root, p), "maks": limit, "tentang": _about(root, p)}
    for pat, limit in FIELDS.get(f"_cover_{data.get('kind')}", FIELDS["_cover"]).items():
        add(data, pat, limit, [])
    if data.get("kind") == "topik":
        for n, page in enumerate(data["pages"]):
            spots = [([k], cap) for k, cap in TOPIK_PAGE.items() if isinstance(page.get(k), str) and page[k]]
            for path, cap in spots + list(_topik_blocks(page.get("blocks") or [], ["blocks"])):
                asli = _get(page, path)
                out[".".join(["pages", str(n)] + path)] = {"asli": asli, "maks": min(cap, int(len(asli) * 1.1) + 10),
                                                         "tentang": page.get("title") or page.get("label")}
        return out
    for n, page in enumerate(data["pages"]):
        for pat, limit in FIELDS.get(page["type"], {}).items():
            add(page, pat, limit, ["pages", str(n)], page["type"])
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


def numbers_ok(text: str, allowed: set[float]) -> bool:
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
        raise ValueError("jawaban bukan objek JSON")
    return out


def _set(data: dict, path: str, value: str) -> None:
    parts = path.split(".")
    parent = _get(data, parts[:-1])
    if isinstance(parent, list):
        parent[int(parts[-1])] = value
    else:
        parent[parts[-1]] = value


def write(data: dict, on_progress=None) -> dict:
    """Rewrite the narrative fields with Claude Code when available; mark data['narrative_source'].
    on_progress(done, total) is called as each batch returns (the report worker's progress bar)."""
    sources = data.pop("_sumber", None) or []
    data["narrative_source"] = "template"
    todo = fields(data)
    if not todo or shutil.which("claude") is None:
        if on_progress:
            on_progress(1, 1)
        return data
    facts, paths = _facts(data), list(todo)
    size = -(-len(paths) // -(-len(paths) // BATCH))

    def ask(chunk: list[str]) -> dict:
        prompt = BRIEF + "\n\n" + json.dumps({"fields": {p: todo[p] for p in chunk}, "sumber": sources, "data": facts},
                                              ensure_ascii=False)
        try:
            return _claude(prompt)
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as err:
            log.warning("narasi Claude Code gagal untuk %d field, pakai teks deterministik: %s", len(chunk), err)
            return {}
    chunks = [paths[k:k + size] for k in range(0, len(paths), size)]
    answer = {}
    with ThreadPoolExecutor(len(chunks)) as pool:
        for done, fut in enumerate(as_completed([pool.submit(ask, c) for c in chunks]), 1):
            answer.update(fut.result())
            if on_progress:
                on_progress(done, len(chunks))
    allowed = allowed_numbers(data) | allowed_numbers(sources)
    applied = dropped = 0
    for path, text in answer.items():
        if path not in todo or not isinstance(text, str) or not text.strip():
            continue
        fitted = _fit(text, todo[path]["maks"])
        if fitted is None or not numbers_ok(fitted, allowed):
            dropped += 1
            log.warning("%s tetap deterministik (%s): %r", path, "terlalu panjang" if fitted is None else
                        "angka tidak ada di data", text[:120])
            continue
        _set(data, path, fitted.rstrip(".") if path.endswith(("title", "headline")) else fitted)
        applied += 1
    log.info("narasi Claude Code: %d dari %d field ditulis ulang, %d dibuang penjaga", applied, len(todo), dropped)
    if applied:
        data["narrative_source"] = "llm"
    return data
