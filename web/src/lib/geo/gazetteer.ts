/**
 * Province gazetteer: which of the 34 map provinces a news title or snippet names. Pure; tested in gazetteer.test.ts.
 *
 * A province is named by its own name (both spellings, the common abbreviation) or by its capital or a major
 * city/regency. Matching is case-sensitive on whole words (proper nouns are capitalised in Indonesian news),
 * longest name first, so "Papua Barat" never also counts as "Papua" and "Kepulauan Riau" never as "Riau".
 * Left out on purpose because they are everyday words or common personal names: Batu, Bima, Metro, Lebak,
 * Batang, Kuningan, Kapuas (river in Kalbar, regency in Kalteng), Nusantara, Landak, Malaka. Serang, Banjar, Buru,
 * Seram and Agam count only with "Kota"/"Kabupaten"/"Pulau" in front. Football clubs and set phrases such as
 * "Bali United" or "Medan Perang" are removed before matching (STOP_PHRASES).
 * The four provinces created in 2022 are not in the map geometry: Papua Selatan, Papua Tengah and Papua
 * Pegunungan count as Papua; Papua Barat Daya counts as Papua Barat.
 */

const TERMS: Record<string, readonly string[]> = {
  aceh: ["Aceh", "NAD", "Banda Aceh", "Lhokseumawe", "Langsa", "Sabang", "Meulaboh", "Bireuen", "Pidie"],
  "sumatera-utara": ["Sumatera Utara", "Sumatra Utara", "Sumut", "Medan", "Binjai", "Pematangsiantar", "Sibolga", "Deli Serdang", "Tapanuli", "Nias", "Danau Toba", "Langkat", "Asahan"],
  "sumatera-barat": ["Sumatera Barat", "Sumatra Barat", "Sumbar", "Padang", "Bukittinggi", "Payakumbuh", "Mentawai", "Pariaman", "Kabupaten Agam", "Tanah Datar"],
  riau: ["Riau", "Pekanbaru", "Dumai", "Siak", "Kampar", "Bengkalis", "Pelalawan", "Indragiri Hulu", "Indragiri Hilir", "Rokan Hulu", "Rokan Hilir", "Kuantan Singingi"],
  "kepulauan-riau": ["Kepulauan Riau", "Kepri", "Tanjungpinang", "Tanjung Pinang", "Batam", "Bintan", "Natuna", "Karimun", "Anambas", "Lingga"],
  jambi: ["Jambi", "Kerinci", "Sungai Penuh", "Bungo", "Tebo", "Sarolangun", "Merangin"],
  "sumatera-selatan": ["Sumatera Selatan", "Sumatra Selatan", "Sumsel", "Palembang", "Ogan Komering Ilir", "Ogan Komering Ulu", "Ogan Ilir", "Musi Banyuasin", "Banyuasin", "Muara Enim", "Lubuklinggau", "Prabumulih", "Lahat", "Pagar Alam"],
  "kepulauan-bangka-belitung": ["Kepulauan Bangka Belitung", "Bangka Belitung", "Bangka-Belitung", "Babel", "Pangkalpinang", "Pangkal Pinang", "Belitung", "Bangka"],
  bengkulu: ["Bengkulu", "Mukomuko", "Rejang Lebong", "Kepahiang"],
  lampung: ["Lampung", "Pesawaran", "Pringsewu", "Tulang Bawang", "Way Kanan", "Tanggamus"],
  "dki-jakarta": ["DKI Jakarta", "DKI", "Jakarta", "Kepulauan Seribu"],
  "jawa-barat": ["Jawa Barat", "Jabar", "Bandung", "Bogor", "Bekasi", "Depok", "Cirebon", "Sukabumi", "Tasikmalaya", "Garut", "Karawang", "Cimahi", "Cianjur", "Purwakarta", "Subang", "Indramayu", "Majalengka", "Sumedang", "Pangandaran", "Ciamis", "Kota Banjar"],
  banten: ["Banten", "Kota Serang", "Kabupaten Serang", "Tangerang", "Tangerang Selatan", "Tangsel", "Cilegon", "Pandeglang"],
  "jawa-tengah": ["Jawa Tengah", "Jateng", "Semarang", "Surakarta", "Solo", "Magelang", "Pekalongan", "Tegal", "Salatiga", "Purwokerto", "Banyumas", "Kudus", "Pati", "Jepara", "Rembang", "Blora", "Cilacap", "Klaten", "Boyolali", "Sragen", "Kendal", "Demak", "Brebes", "Wonogiri", "Kebumen", "Purworejo", "Grobogan", "Karanganyar", "Sukoharjo", "Temanggung", "Wonosobo", "Banjarnegara", "Purbalingga", "Pemalang"],
  "di-yogyakarta": ["DI Yogyakarta", "Daerah Istimewa Yogyakarta", "DIY", "Yogyakarta", "Yogya", "Jogja", "Jogjakarta", "Sleman", "Bantul", "Gunungkidul", "Gunung Kidul", "Kulon Progo"],
  "jawa-timur": ["Jawa Timur", "Jatim", "Surabaya", "Malang", "Sidoarjo", "Kediri", "Madiun", "Jember", "Banyuwangi", "Probolinggo", "Pasuruan", "Mojokerto", "Blitar", "Gresik", "Lamongan", "Tuban", "Bojonegoro", "Ngawi", "Ponorogo", "Pacitan", "Tulungagung", "Trenggalek", "Lumajang", "Bondowoso", "Situbondo", "Madura", "Bangkalan", "Sampang", "Pamekasan", "Sumenep", "Jombang", "Nganjuk", "Magetan"],
  bali: ["Bali", "Denpasar", "Badung", "Gianyar", "Tabanan", "Buleleng", "Karangasem", "Klungkung", "Bangli", "Jembrana", "Kuta", "Ubud", "Nusa Penida"],
  "nusa-tenggara-barat": ["Nusa Tenggara Barat", "NTB", "Mataram", "Lombok", "Sumbawa", "Dompu"],
  "nusa-tenggara-timur": ["Nusa Tenggara Timur", "NTT", "Kupang", "Flores", "Sumba", "Ende", "Maumere", "Sikka", "Labuan Bajo", "Manggarai", "Alor", "Rote Ndao", "Timor Tengah Selatan", "Timor Tengah Utara", "Belu", "Lembata", "Ngada", "Nagekeo", "Sabu Raijua"],
  "kalimantan-barat": ["Kalimantan Barat", "Kalbar", "Pontianak", "Singkawang", "Ketapang", "Sambas", "Sintang", "Kubu Raya", "Sanggau", "Kapuas Hulu", "Melawi", "Bengkayang", "Sekadau", "Mempawah"],
  "kalimantan-tengah": ["Kalimantan Tengah", "Kalteng", "Palangka Raya", "Palangkaraya", "Sampit", "Kotawaringin Barat", "Kotawaringin Timur", "Pangkalan Bun", "Pulang Pisau", "Katingan", "Gunung Mas", "Seruyan", "Lamandau", "Sukamara", "Murung Raya"],
  "kalimantan-selatan": ["Kalimantan Selatan", "Kalsel", "Banjarmasin", "Banjarbaru", "Tanah Bumbu", "Kotabaru", "Hulu Sungai Selatan", "Hulu Sungai Tengah", "Hulu Sungai Utara", "Tabalong", "Tanah Laut", "Barito Kuala", "Balangan", "Tapin"],
  "kalimantan-timur": ["Kalimantan Timur", "Kaltim", "Samarinda", "Balikpapan", "Bontang", "Kutai Kartanegara", "Kutai Timur", "Kutai Barat", "Penajam Paser Utara", "Paser", "Berau", "IKN", "Ibu Kota Nusantara"],
  "kalimantan-utara": ["Kalimantan Utara", "Kaltara", "Tarakan", "Tanjung Selor", "Nunukan", "Malinau", "Bulungan", "Tana Tidung"],
  "sulawesi-utara": ["Sulawesi Utara", "Sulut", "Manado", "Bitung", "Tomohon", "Minahasa", "Kotamobagu", "Sangihe", "Talaud", "Bolaang Mongondow"],
  gorontalo: ["Gorontalo", "Boalemo", "Pohuwato", "Bone Bolango"],
  "sulawesi-tengah": ["Sulawesi Tengah", "Sulteng", "Palu", "Poso", "Morowali", "Banggai", "Donggala", "Luwuk", "Tolitoli", "Parigi Moutong", "Sigi", "Buol"],
  "sulawesi-barat": ["Sulawesi Barat", "Sulbar", "Mamuju", "Majene", "Polewali Mandar", "Mamasa", "Pasangkayu"],
  "sulawesi-selatan": ["Sulawesi Selatan", "Sulsel", "Makassar", "Gowa", "Maros", "Parepare", "Palopo", "Bulukumba", "Takalar", "Sidrap", "Pinrang", "Toraja", "Tana Toraja", "Luwu", "Bantaeng", "Jeneponto", "Selayar", "Wajo", "Soppeng", "Barru", "Pangkep", "Sinjai", "Enrekang", "Bone"],
  "sulawesi-tenggara": ["Sulawesi Tenggara", "Sultra", "Kendari", "Baubau", "Konawe", "Konawe Selatan", "Kolaka", "Muna", "Buton", "Wakatobi", "Bombana"],
  maluku: ["Maluku", "Ambon", "Tual", "Pulau Seram", "Maluku Tengah", "Kepulauan Aru", "Saumlaki", "Tanimbar", "Pulau Buru"],
  "maluku-utara": ["Maluku Utara", "Malut", "Ternate", "Tidore", "Sofifi", "Halmahera", "Morotai", "Taliabu", "Kepulauan Sula"],
  "papua-barat": ["Papua Barat", "Papua Barat Daya", "Manokwari", "Sorong", "Raja Ampat", "Fakfak", "Kaimana", "Teluk Bintuni", "Teluk Wondama", "Maybrat", "Tambrauw"],
  papua: ["Papua", "Papua Selatan", "Papua Tengah", "Papua Pegunungan", "Jayapura", "Merauke", "Timika", "Mimika", "Nabire", "Wamena", "Biak", "Jayawijaya", "Puncak Jaya", "Intan Jaya", "Yahukimo", "Keerom", "Sarmi", "Boven Digoel", "Asmat", "Mappi", "Paniai", "Dogiyai", "Deiyai", "Lanny Jaya", "Nduga", "Tolikara", "Pegunungan Bintang", "Yalimo", "Mamberamo"],
};

/** Province keys covered by the gazetteer (same keys as PROVINCE_SHAPES). */
export const GAZETTEER_KEYS: readonly string[] = Object.keys(TERMS);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** term → province, with the all-caps spelling too (titles in capitals); longest first so it wins at a position. */
const LOOKUP = new Map<string, string>();
for (const [key, terms] of Object.entries(TERMS)) {
  for (const t of terms) {
    LOOKUP.set(t, key);
    LOOKUP.set(t.toUpperCase(), key);
  }
}
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(${[...LOOKUP.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|")})(?![\\p{L}\\p{N}])`,
  "gu",
);

/** Place names inside set phrases or club names that are not about the place. */
const STOP_PHRASES = /\b(?:Medan (?:Perang|Laga|Tempur|Juang)|Madura United|Bali United|Malut United|Semen Padang|Selat Malaka)\b/giu;

/** Province keys named in `text` (each once). */
export function provincesIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.replace(STOP_PHRASES, " ").matchAll(PATTERN)) out.add(LOOKUP.get(m[1])!);
  return out;
}

const DATELINE = /^\s*(.{1,40}?)\s+[-–—]{1,2}\s+/;

/**
 * Drop wire datelines at the start of a snippet ("JPNN.com - JAKARTA - …", "RRI.CO.ID, Jakarta – …"): they name
 * where the newsroom sits, not where the story is. A prefix counts as a dateline when it has at most three words,
 * all capitalised or an outlet domain, and contains a domain, a comma or only capitals ("Gubernur Jawa Barat
 * Dedi Mulyadi - …" is a sentence, not a dateline); at most two are removed.
 */
export function stripDateline(snippet: string): string {
  let s = snippet;
  for (let i = 0; i < 2; i++) {
    const m = s.match(DATELINE);
    if (!m) break;
    const words = m[1].split(/[\s,]+/).filter(Boolean);
    const marked = m[1].includes(".") || m[1].includes(",") || m[1] === m[1].toUpperCase();
    if (words.length > 3 || !marked || !words.every((w) => /^[\p{Lu}\p{N}]/u.test(w) || w.includes("."))) break;
    s = s.slice(m[0].length);
  }
  return s;
}

/** Provinces an article names in its title or (dateline-free) snippet. */
export function articleProvinces(title: string, snippet: string | null): Set<string> {
  return provincesIn(`${title}\n${snippet ? stripDateline(snippet) : ""}`);
}
