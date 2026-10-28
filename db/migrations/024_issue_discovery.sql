-- Issue discovery (pipeline/bakom_pipeline/discover.py): new issues emerge every day, so the tracked set is no longer
-- only the hand-written list. Each issue carries its own matcher keywords and a one-line description (`about`, what Jev
-- reads as the option's criterion); the pipeline adds issues it discovers (origin 'auto'), extends keywords, and retires
-- an auto issue no article matched for a week. Seed issues (origin 'seed') are never retired automatically.
-- keywords null = fall back to the list in pipeline/bakom_pipeline/issues.py (rows added by hand or by web/scripts/seed.ts).
ALTER TABLE issues
  ADD COLUMN IF NOT EXISTS about text,
  ADD COLUMN IF NOT EXISTS keywords text[],
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'seed',
  ADD COLUMN IF NOT EXISTS first_seen timestamptz,
  ADD COLUMN IF NOT EXISTS last_seen timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'issues_origin_check') THEN
    ALTER TABLE issues ADD CONSTRAINT issues_origin_check CHECK (origin IN ('seed', 'auto'));
  END IF;
END $$;

-- The keyword lists of issues.py ISSUES as of this migration; only where a row has none yet (idempotent, and a list
-- the pipeline already extended is kept).
UPDATE issues i SET about = coalesce(i.about, s.about), keywords = s.keywords
FROM (VALUES
  ('2-tahun-pemerintahan', 'capaian dan evaluasi dua tahun pemerintahan Prabowo-Gibran',
   ARRAY['2 tahun prabowo', 'dua tahun prabowo', '2 tahun pemerintahan', 'dua tahun pemerintahan', '2 tahun prabowo-gibran', 'dua tahun prabowo-gibran']),
  ('3-juta-rumah', 'program 3 juta rumah, perumahan rakyat dan rumah subsidi',
   ARRAY['3 juta rumah', 'tiga juta rumah', 'rumah subsidi', 'flpp', 'program perumahan']),
  ('ckg', 'program Cek Kesehatan Gratis (CKG)',
   ARRAY['cek kesehatan gratis', 'pemeriksaan kesehatan gratis', 'ckg']),
  ('demo-20-oktober', 'demonstrasi atau aksi mahasiswa dan masyarakat sipil 20 Oktober',
   ARRAY['demo 20 oktober', 'aksi 20 oktober', 'demo mahasiswa', 'aksi mahasiswa', 'bem si', 'bem ui']),
  ('hilirisasi-bbm', 'hilirisasi, harga dan pasokan BBM, subsidi energi',
   ARRAY['hilirisasi', 'bbm', 'pertalite', 'pertamax', 'solar subsidi', 'antrean spbu']),
  ('ihsg-msci-danantara', 'IHSG, indeks MSCI, pasar modal, rupiah dan Danantara',
   ARRAY['ihsg', 'msci', 'danantara', 'bursa efek', 'pasar saham', 'rupiah melemah']),
  ('ijazah-posisi-wapres', 'polemik ijazah dan posisi Wakil Presiden Gibran',
   ARRAY['ijazah gibran', 'ijazah jokowi', 'ijazah palsu', 'pemakzulan gibran', 'posisi wapres']),
  ('kabinet-reshuffle', 'kabinet, reshuffle dan pergantian menteri',
   ARRAY['reshuffle', 'perombakan kabinet', 'kocok ulang kabinet', 'kabinet merah putih']),
  ('karhutla', 'kebakaran hutan dan lahan, kabut asap',
   ARRAY['karhutla', 'kebakaran hutan', 'kebakaran lahan', 'kabut asap', 'titik panas']),
  ('kopdes-gaji-asn', 'Koperasi Desa Merah Putih dan gaji ASN',
   ARRAY['koperasi desa merah putih', 'kopdes', 'koperasi merah putih', 'gaji asn', 'gaji pns']),
  ('korupsi-hukum', 'korupsi dan penegakan hukum (KPK, Kejaksaan, Polri)',
   ARRAY['korupsi', 'kpk', 'kejagung', 'kejaksaan agung', 'tipikor', 'gratifikasi']),
  ('mbg', 'program Makan Bergizi Gratis (MBG) dan Badan Gizi Nasional',
   ARRAY['makan bergizi gratis', 'mbg', 'badan gizi nasional', 'sppg']),
  ('sekolah-rakyat', 'program Sekolah Rakyat',
   ARRAY['sekolah rakyat']),
  ('serangan-saudi', 'serangan di Arab Saudi dan keselamatan jemaah Indonesia',
   ARRAY['serangan saudi', 'serangan arab saudi', 'dubes saudi', 'jemaah umrah aman']),
  ('survei-kepuasan', 'survei kepuasan publik terhadap pemerintah',
   ARRAY['survei kepuasan', 'kepuasan publik', 'tingkat kepuasan', 'kepuasan terhadap pemerintah']),
  ('swasembada-pangan', 'swasembada pangan, beras, Bulog dan ketahanan pangan',
   ARRAY['swasembada', 'ketahanan pangan', 'bulog', 'cadangan beras', 'harga beras'])
) AS s(key, about, keywords)
WHERE i.key = s.key AND i.keywords IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT INSERT, UPDATE ON issues TO bakom_pipeline;
  END IF;
END $$;
