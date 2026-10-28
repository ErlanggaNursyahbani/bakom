# Pipeline produksi di iMac OLRANGE (macOS)

Runbook memindahkan pipeline produksi dari laptop ke iMac OLRANGE (Tailscale `100.84.10.73`). iMac menulis
**langsung ke Neon** (database produksi yang dibaca Vercel). Tidak ada lagi salin penuh `bakom_dev` → Neon dari
laptop: salinan penuh menghapus akun, persetujuan dan laporan terbit yang dibuat di dashboard live.

Lima tugas launchd (LaunchAgent, jalan di sesi pengguna yang login):

| Label | Jadwal | Perintah | Isi |
|---|---|---|---|
| `com.bakom.feed` | tiap 30 menit (+ saat dimuat) | `run-with-keys.sh run` | ingest (RSS, Google News, GDELT) → label → skor edisi berjalan |
| `com.bakom.search` | tiap 15 menit (+ saat dimuat) | `run-with-keys.sh search` | Google News + GDELT 1 jam terakhir → label + skor bila ada artikel baru |
| `com.bakom.daily-report` | 07.10 WIB | `pipeline/run-daily.sh` | tarik Apify (berbayar, dibatasi) → tutup edisi (`freeze`) → temukan isu baru (`discover`, satu panggilan Claude) → label sisa → `rescore` → bangun 3 PDF (narasi lewat Claude Code) → simpan **langsung terbit** di `generated_reports` |
| `com.bakom.deliver` | tiap 10 menit | `run-with-keys.sh deliver` | kirim PDF yang baru **terbit** sebagai **DM Lark ke Erlangga** (penerima tetap di kode, tidak bisa diubah lewat pengaturan) |
| `com.bakom.report-worker` | selalu jalan (`KeepAlive`, + saat dimuat) | `run-with-keys.sh worker` | kerjakan antrean **Generate** di /laporan (`report_jobs`, Laporan v2): data → narasi (Claude Code) → HTML → PDF, cek antrean tiap 6 menit (koneksi ditutup di antaranya supaya Neon bisa tidur; job baru mulai paling lambat 6 menit setelah Generate). **Butuh migrasi `023_report_jobs.sql` di Neon dulu**; tanpa tabel itu worker keluar dengan pesan jelas di log dan launchd mencobanya lagi tiap 5 menit (`ThrottleInterval`) |

Tarikan Apify harian (disetujui pengguna): TikTok, Instagram, YouTube, Threads, X, masing-masing maks. 100 item dari
24 jam terakhir; setiap run dibatasi server-side dengan `maxTotalChargeUsd` (estimasi biaya konektor). Platform yang
gagal dicatat di log lalu dilewati; laporan tetap dibuat. Cek perkiraan biaya tanpa memanggil Apify:
`BAKOM_APIFY_ENABLED=1 deploy/imac/neon-env.sh pipeline/run-with-keys.sh apify --platform x --max-items 100 --since 1d --dry-run`.

Kelimanya dijalankan lewat `deploy/imac/neon-env.sh`, yang mengisi `DATABASE_URL` dari Keychain. Semua langkah
tulis memakai kunci DB yang sama (`pg_try_advisory_lock`), jadi `feed`, `search` dan `daily-report` tidak menulis bersamaan.
Laporan harian **langsung terbit** (`run-daily.sh` men-set `BAKOM_REPORTS_AUTO_PUBLISH=1`): semua peran (termasuk
Viewer) bisa mengunduhnya di Overview (**Unduh Daily Brief**, mengikuti tanggal di bilah atas) dan di **Laporan →
Laporan harian**, dan `deliver` mengirim ketiga PDF + satu baris teks ke DM Lark Erlangga, sekali per laporan
(`delivered_at`). Laporan yang keliru: Analyst/Admin menekan **Tarik** (kembali jadi draf, Viewer tidak melihatnya,
tercatat di audit log), lalu buat ulang dengan `run-daily.sh <tanggal>` (lihat langkah 9) atau Admin menerbitkannya lagi.

## 0. Instalasi satu perintah (disarankan)

Di Terminal iMac (akun `imac`), setelah `gh` terpasang dan login (`brew install gh && gh auth login`; repo privat,
jadi `curl | bash` tidak bisa):

```bash
[ -d ~/bakom ] || gh repo clone ErlanggaNursyahbani/bakom ~/bakom; bash ~/bakom/deploy/imac/install.sh
```

`install.sh` aman dijalankan berulang. Ia mengecek prasyarat (git, Python 3.12+, Chrome, zona waktu WIB, login
otomatis, `pmset`), lalu `git pull` (bila repo berubah, versi terbaru installer dijalankan ulang otomatis), membuat
`pipeline/.venv` + `pip install -e pipeline`, menanyakan item Keychain langkah 4 yang belum ada (input tersembunyi),
mengecek `claude -p` dan `lark-cli doctor`, menjalankan uji mandiri baca-saja (Daily Brief kemarin dari Neon, tanpa
narasi, tanpa `--store`, ke `/tmp/bakom-selftest-<tanggal>`), lalu memasang tugas launchd **setelah konfirmasi
`ya`** (`com.bakom.feed` langsung menulis ke Neon, jadi laptop harus sudah berhenti; lihat langkah 7). Di akhir ada
ringkasan OK / yang masih harus dilakukan; ulangi perintah yang sama setelah membereskannya.
`--dry-run` mencetak langkah tanpa mengubah apa pun dan tanpa menyentuh Keychain; `--yes` memasang launchd tanpa
bertanya. Langkah 1–6 di bawah adalah versi manual dari hal yang sama.

## 1. Prasyarat (sekali)

```bash
xcode-select --install                       # git, compiler
sudo systemsetup -settimezone Asia/Jakarta   # jadwal launchd memakai jam sistem: harus WIB
sudo systemsetup -gettimezone
```

- Python 3.12+ (`brew install python@3.12`), Node 20+ (`brew install node`).
- **Claude Code CLI** untuk narasi laporan (`claude -p`, memakai login Claude Code, bukan API key), terpasang di
  `~/.local/bin` (PATH plist `feed`, `search`, `daily-report` dan `report-worker` sudah memuatnya) dan login di akun macOS pipeline:
  ```bash
  curl -fsSL https://claude.ai/install.sh | bash   # memasang ~/.local/bin/claude
  claude                                           # sekali, interaktif: /login, lalu keluar
  claude -p "balas: ok"                            # cek tanpa interaksi; harus mencetak ok
  ```
  Tanpa `claude` (atau belum login), narasi jatuh ke kalimat templat faktual dan laporan tetap dibuat.
- **Google Chrome** terpasang di `/Applications` (PDF dirender Playwright dengan Chrome sistem, tanpa unduh browser).
- Akun macOS untuk pipeline **login otomatis** (System Settings → Users & Groups → Automatically log in): LaunchAgent
  dan Keychain login hanya tersedia selama sesi itu aktif.

## 2. Repo dan venv

```bash
git clone git@github.com:ErlanggaNursyahbani/bakom.git ~/bakom
cd ~/bakom/pipeline
python3.12 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/python -m pytest -q                 # tanpa TEST_DATABASE_URL, uji DB dilewati
```

Tidak perlu `playwright install`: render memakai `channel="chrome"`.

## 3. lark-cli (DM laporan ke Erlangga)

```bash
npm install -g @larksuite/cli                 # lark-cli; pastikan folder bin global npm ada di PATH plist
lark-cli config init                          # app id + secret aplikasi bot (diisi pengguna)
lark-cli doctor
```

Dikirim **sebagai bot** (`--as bot`): pengguna tidak bisa mengirim DM ke dirinya sendiri, dan token bot tidak kedaluwarsa
seperti token pengguna. Penerima satu-satunya adalah open_id Erlangga (`RECIPIENT` di
`pipeline/bakom_pipeline/reports/deliver.py`); tidak ada variabel atau pengaturan untuk penerima lain. Erlangga harus
berada dalam cakupan ketersediaan aplikasi bot di Lark. Uji tanpa mengirim:
`lark-cli im +messages-send --profile bakom --as bot --user-id ou_989d73560ede804cbf02b174937aa627 --text "uji" --dry-run`.

## 4. Rahasia di Keychain (diisi pengguna, jangan pernah di file)

Akun item selalu `bakom`. `-w` di akhir membuat `security` menanyakan nilainya, jadi nilai tidak masuk riwayat shell.

| Item (`-s`) | Isi |
|---|---|
| `bakom-neon-url` | `DATABASE_URL` Neon (connection string produksi) |
| `bakom-typesafe` | `TYPESAFE_API_KEY` (label Jev) |
| `bakom-apify` | `APIFY_TOKEN` (Apify, berbayar; hanya `run-daily.sh` yang membukanya dengan `BAKOM_APIFY_ENABLED=1`) |
| `bakom-citizen-hmac` | `CITIZEN_HMAC_KEY` (kunci pseudonim warga, ≥ 32 byte; **harus sama** dengan yang dipakai sebelumnya) |

```bash
for s in bakom-neon-url bakom-typesafe bakom-apify bakom-citizen-hmac; do
  echo "$s:"; security add-generic-password -U -s "$s" -a bakom -w
done
security find-generic-password -s bakom-neon-url -a bakom >/dev/null && echo "ada"   # cek tanpa mencetak nilai
```

Saat launchd pertama kali membaca item, macOS bisa bertanya izin: pilih **Always Allow** untuk `security`.

## 5. Uji manual sebelum menjadwalkan

```bash
cd ~/bakom
deploy/imac/neon-env.sh pipeline/run-with-keys.sh status          # baca saja: run terakhir, sumber, artikel
deploy/imac/neon-env.sh pipeline/run-with-keys.sh report --kind daily --out /tmp/bakom-uji   # render tanpa --store
```

Jangan jalankan `backfill`, `rescore` atau `run-daily.sh` ke Neon sebelum laptop berhenti menulis ke Neon (langkah 7).

## 6. Pasang launchd

```bash
cd ~/bakom
mkdir -p ~/Library/Logs/bakom
for f in deploy/imac/com.bakom.*.plist; do
  sed -e "s#__REPO__#$PWD#g" -e "s#__HOME__#$HOME#g" "$f" \
    > ~/Library/LaunchAgents/"$(basename "$f")"
  plutil -lint ~/Library/LaunchAgents/"$(basename "$f")"
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/"$(basename "$f")"
done
launchctl list | grep com.bakom
```

Mengubah plist: `launchctl bootout gui/$(id -u)/com.bakom.deliver`, ulangi `sed` untuk file
itu, lalu `bootstrap` lagi.

## 7. Pindah dari laptop (sekali, berurutan)

1. Di laptop: hentikan semua penjadwal yang menulis ke Neon (Prefect `serve`, cron, skrip salin penuh). Mulai saat
   ini jangan pernah menyalin `bakom_dev` ke Neon lagi.
2. Pastikan migrasi Neon sudah sampai `021_generated_reports.sql` (dijalankan bersama deploy web yang memuat kodenya),
   dan `023_report_jobs.sql` sebelum `com.bakom.report-worker` dipasang.
3. Di iMac: langkah 6. `com.bakom.feed` langsung berjalan sekali (`RunAtLoad`).
4. Besok pagi 07.10 WIB: cek log `daily-report`, lalu buka dashboard **Laporan → Laporan harian**: harus ada 3 laporan
   terbit, dan dalam 10 menit DM Lark berisi 3 PDF.

## 8. Agar iMac tidak tidur

```bash
sudo pmset -a sleep 0 disksleep 0 displaysleep 15 womp 1 autorestart 1
pmset -g                                     # cek: sleep 0, autorestart 1
```

`autorestart 1` menyalakan kembali iMac setelah listrik padam (lalu login otomatis, LaunchAgent jalan lagi).
Alternatif tanpa mengubah pengaturan sistem: `caffeinate -dimsu &` di sesi login (hilang saat logout/restart).

## 9. Log, cek, hentikan

| Apa | Perintah |
|---|---|
| Log | `~/Library/Logs/bakom/{feed,search,daily-report,deliver,report-worker}.log` (`tail -f ~/Library/Logs/bakom/daily-report.log`) |
| Status tugas | `launchctl print gui/$(id -u)/com.bakom.daily-report \| grep -E 'state\|last exit'` |
| Jalankan sekarang | `launchctl kickstart gui/$(id -u)/com.bakom.feed` |
| Status pipeline | `deploy/imac/neon-env.sh pipeline/run-with-keys.sh status` (juga `/admin/kesehatan` di dashboard) |
| Hentikan satu | `launchctl bootout gui/$(id -u)/com.bakom.deliver` |
| Hentikan semua | `for l in feed search daily-report deliver report-worker; do launchctl bootout gui/$(id -u)/com.bakom.$l; done` |
| Ulang laporan satu tanggal | **Tarik** dulu di /laporan, lalu `deploy/imac/neon-env.sh pipeline/run-daily.sh 2026-10-23` (menimpa draf/ditolak, **tidak pernah** yang terbit; ikut menarik Apify lagi) |

Log tidak dirotasi otomatis; kosongkan bila besar: `: > ~/Library/Logs/bakom/feed.log`.
Laporan di `generated_reports` dipangkas otomatis saat menyimpan: draf/ditolak 30 hari, terbit 90 hari.
