"""Cluster definitions for the Media Summary (issues -> ~12 clusters) and the MBG/BGN sub-clusters (keyword rules).

Editable data: keys and names match the curated `clusters` rows of 20 Okt (scope umum / mbg), so a live edition reads
like the reference. First matching rule wins. Keywords are lowercase, matched whole-word on title + snippet
(Indonesian and English), the same way issues.py matches issues.
"""
import re

# Media Summary: an article joins the first cluster that lists its issue_key and, when the rule has keywords, whose
# keywords it contains. Government articles with no tracked issue fall into ISU_LAIN.
MEDIA = [
    {"key": "evaluasi-2-tahun-survei", "name": "Evaluasi 2 Tahun & Survei",
     "issues": ["2-tahun-pemerintahan", "survei-kepuasan", "demo-20-oktober"]},
    {"key": "karhutla-bencana", "name": "Karhutla & Bencana", "issues": ["karhutla"]},
    {"key": "ihsg-msci-danantara", "name": "IHSG, MSCI & Danantara", "issues": ["ihsg-msci-danantara"]},
    {"key": "bbm-energi", "name": "BBM & Energi", "issues": ["hilirisasi-bbm"],
     "keywords": ["bbm", "spbu", "pertalite", "pertamax", "solar", "lpg", "listrik", "energi", "pertamina"]},
    {"key": "hilirisasi-investasi", "name": "Hilirisasi & Investasi", "issues": ["hilirisasi-bbm"]},
    {"key": "korupsi-penegakan-hukum", "name": "Korupsi & Penegakan Hukum", "issues": ["korupsi-hukum"]},
    {"key": "layanan-dasar", "name": "Layanan Dasar (SR, CKG, Rumah)",
     "issues": ["sekolah-rakyat", "ckg", "3-juta-rumah"]},
    {"key": "makan-bergizi-gratis", "name": "Makan Bergizi Gratis", "issues": ["mbg"]},
    {"key": "kopdes-merah-putih", "name": "Kopdes Merah Putih", "issues": ["kopdes-gaji-asn"]},
    {"key": "wapres-gibran", "name": "Wapres Gibran", "issues": ["ijazah-posisi-wapres"]},
    {"key": "presiden-istana-kabinet", "name": "Presiden, Istana & Kabinet", "issues": ["kabinet-reshuffle"]},
    {"key": "pangan-swasembada", "name": "Pangan & Swasembada", "issues": ["swasembada-pangan"]},
]
ISU_LAIN = {"key": "isu-lain", "name": "Isu lain"}

# MBG/BGN sub-clusters. Order matters: specific events (keracunan, pengawasan) before the broad ones (sekolah, dapur).
MBG = [
    {"key": "mbg-keracunan-keamanan-pangan", "name": "Keracunan & Keamanan Pangan", "short": "Keracunan",
     "keywords": ["keracunan", "keracunan massal", "e. coli", "e.coli", "bakteri", "diare", "muntah", "mual",
                  "keamanan pangan", "poisoning", "food poisoning", "food safety", "outbreak"]},
    {"key": "mbg-pengawasan-bpk-hukum", "name": "Pengawasan, Temuan BPK & Kasus Hukum", "short": "Pengawasan",
     "keywords": ["bpk", "temuan", "kejagung", "kejaksaan", "kpk", "korupsi", "dicopot", "pencopotan", "sanksi",
                  "audit", "inspektorat", "motor listrik", "polisi", "polres", "polda", "penyelidikan", "diperiksa",
                  "corruption", "investigation", "probe", "fraud", "pengawasan", "penyelewengan"]},
    {"key": "mbg-prasmanan", "name": "MBG Prasmanan", "short": "Prasmanan", "keywords": ["prasmanan", "buffet"]},
    {"key": "mbg-anggaran-efisiensi", "name": "Anggaran & Efisiensi", "short": "Anggaran",
     "keywords": ["anggaran", "apbn", "apbd", "efisiensi", "triliun", "pagu", "budget", "realisasi anggaran",
                  "serapan", "spending"]},
    {"key": "mbg-perluasan-sasaran", "name": "Perluasan Sasaran (3B & Kelompok Khusus)", "short": "3B",
     "keywords": ["ibu hamil", "ibu menyusui", "balita", "3b", "santri", "pesantren", "lansia", "disabilitas",
                  "pregnant", "toddlers", "breastfeeding"]},
    {"key": "mbg-ekonomi-lokal", "name": "Ekonomi Lokal (UMKM, Petani, Peternak)", "short": "Ekonomi lokal",
     "keywords": ["umkm", "petani", "peternak", "nelayan", "pemasok", "supplier", "ekonomi lokal", "bumdes",
                  "koperasi", "lapangan kerja", "farmers", "local economy", "jobs"]},
    {"key": "mbg-capaian-dampak-gizi", "name": "Capaian & Dampak Gizi", "short": "Capaian gizi",
     "keywords": ["gizi", "stunting", "nutrisi", "penerima manfaat", "capaian", "dampak", "nutrition",
                  "malnutrition", "beneficiaries"]},
    {"key": "mbg-kritik-politik-opini", "name": "Kritik, Politik & Opini Publik", "short": "Kritik",
     "keywords": ["kritik", "mengkritik", "survei", "opini", "dpr", "politik", "evaluasi", "hentikan", "tolak",
                  "petisi", "criticism", "critics", "opinion", "politics"]},
    {"key": "mbg-sekolah-penerima-pjj", "name": "Sekolah, Data Penerima & PJJ", "short": "Sekolah",
     "keywords": ["sekolah", "siswa", "murid", "pjj", "guru", "pelajar", "data penerima", "libur", "students",
                  "school", "schools", "teachers"]},
    {"key": "mbg-sppg-dapur-mitra", "name": "SPPG, Dapur & Mitra", "short": "SPPG",
     "keywords": ["sppg", "dapur", "mitra", "yayasan", "kitchen", "kitchens", "relawan", "juru masak"]},
]
MBG_LAIN = {"key": "mbg-lain", "name": "Lainnya", "short": "Lainnya"}


def _pattern(words: list[str]) -> re.Pattern:
    alts = sorted((r"\s+".join(map(re.escape, w.split())) for w in words), key=len, reverse=True)
    return re.compile(r"(?<!\w)(?:" + "|".join(alts) + r")(?!\w)", re.IGNORECASE)


_MEDIA_PAT = {r["key"]: _pattern(r["keywords"]) for r in MEDIA if r.get("keywords")}
_MBG_PAT = {r["key"]: _pattern(r["keywords"]) for r in MBG}


def media_cluster(issue_key: str | None, text: str) -> dict:
    """The Media Summary cluster {key, name, ...} of an article (ISU_LAIN when its issue is in no rule)."""
    for rule in MEDIA:
        if issue_key in rule["issues"] and (rule["key"] not in _MEDIA_PAT or _MEDIA_PAT[rule["key"]].search(text)):
            return rule
    return ISU_LAIN


def mbg_cluster(text: str) -> dict:
    """The MBG sub-cluster {key, name, short, ...} of an MBG article (MBG_LAIN when no keyword matches)."""
    for rule in MBG:
        if _MBG_PAT[rule["key"]].search(text):
            return rule
    return MBG_LAIN
