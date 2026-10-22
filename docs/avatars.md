# Avatars: official photos and institution logos

Faces for officials and logos for institutions. They appear in the "Tokoh & K/L" statement register, the officials list and the detail drawers.

## Files

| What | Where |
|---|---|
| Official photos | `web/public/avatars/officials/<slug>.webp` |
| Official portraits (profile header) | `web/public/avatars/officials-lg/<slug>.webp`: 480×600 (4:5) WebP under 60 KB, one for every official photo, from the same Commons file. The UI derives the path from `avatar_path` (same slug), so there is no DB column; `avatars.json` lists it as `portrait`. |
| Institution logos | `web/public/avatars/institutions/<abbr>.webp`. The file name is the abbr lowercased, with every run of non-alphanumeric characters replaced by `-`. For example `ATR/BPN` becomes `atr-bpn`, `Kemenko Polkam` becomes `kemenko-polkam` and `Kementerian Investasi & Hilirisasi` becomes `kementerian-investasi-hilirisasi`. |
| Mapping + credits | `data/seed/avatars.json`: `{officials: [{slug, file, source_url, license, artist, wikidata}], institutions: [{abbr, file, source_url, license, artist}]}`. `file` is the public URL path, such as `/avatars/officials/prabowo-subianto.webp`. |
| DB columns | `db/migrations/010_avatars.sql` adds `officials.avatar_path / avatar_credit / avatar_source_url` and `institutions.logo_path / logo_credit / logo_source_url`. |

Every image is a square 160×160 WebP under 20 KB. Most are 2 to 9 KB.
- Photos are cropped around the face. Six of them got a hand-set crop because the source was a full-body or event shot: zulkifli-hasan, arifah-fauzi, diaz-hendropriyono, andrew-chen-kah-eng, suahasil-nazara and rudy-masud.
- Logos are trimmed to their content, fitted inside 132×132 and padded onto a **white** square. They are never cropped. The white background keeps dark emblems readable in dark mode, so render logos inside a white or light circle or rounded chip.

Loader: set `avatar_path = file`, `avatar_credit = "<artist>, <license>, Wikimedia Commons"` and `avatar_source_url = source_url`. Do the same for institutions with the `logo_*` columns.

## Coverage (as of 2026-10-21, edition 2026-10-20)

| | With image | Total | |
|---|---|---|---|
| Officials (photo) | **59** | 87 | 68% |
| Institutions (logo) | **47** | 55 | 85% |

Licenses:
- Photos: Public domain 43 (mostly Indonesian government works), CC BY-SA 4.0 8, CC0 3, CC BY 3.0 2, CC BY 4.0 2, CC BY-SA 2.0 1.
- Logos: Public domain 41, CC0 3, CC BY-SA 4.0 2, CC BY-SA 3.0 1.

**Officials without a photo (28):**
- No Wikidata item, or no free image on the item: syahganda-nainggolan, rizka-aprianti, achmad-taufik-husein, aji-muhawarman, ardhasena-sopaheluwakan, arthur-joseph-kurup, ateng-sutisna, berton-sp-panjaitan, moh-irhamni, honi-havana, dwi-januanto-nugroho, guswanto, hendro-nugroho, johnny-eddizon-isir, erwin-sinaga, pipit-subiyanto, lukman-f-laisa, muhammad-qodari, naufal-rieki, noer-adi-wardojo, satyawan-pudyatmoko, then-suyanti, ulta-levenia, yvonne-mewengkang.
- **Skipped as ambiguous.** Each of these names matched several people and no item clearly identified our person:
  - **budi-prasetyo** (KPK spokesperson). The only candidate with a photo is a Surakarta DPRD member.
  - **widyawati** (Kemenkes spokesperson). The only candidate with a photo is the actress.
  - **hamdani** (Hutama Karya). The candidate with a photo is a different bureaucrat.
  - **rajiv** (DPR Komisi IV, NasDem). The Indonesian candidate has no photo, and the other candidates are unrelated.

**Institutions without a logo (8):**
- Pemda: a generic bucket with no single emblem.
- BUMN (Hutama Karya): no Hutama Karya logo on Commons.
- Kemenko Perekonomian: only logos of its deputy offices are on Commons.
- BPGMN: no logo on Commons.
- JPPI, CORE, CELIOS, YLBHI: no logo on Commons.

Notes:
- **Bakom:** `bakom.webp` uses the Commons file "Lambang Badan Komunikasi Pemerintah Republik Indonesia (2026)". The client also supplied an official seal at `web/public/brand/bakom-seal.png`. Prefer that one if the UI wants pixel-exact brand assets.
- **Foreign governments:** Malaysia and Singapura use their national coats of arms. Jepang uses the "JapanGov" logo.
- **NEA:** statement speakers like "NEA Singapura (pernyataan lembaga)" fall back to the `Singapura` logo, because NEA is not its own institution row and Commons has no free NEA logo.

## Fallback rule

Show the first one that exists:

1. **Official photo**: `officials.avatar_path`.
2. **Institution logo**: the logo of the official's `institution_abbr` (`institutions.logo_path`). Institution-level speakers in statements, where `official_slug` is null, start here.
3. **Initials monogram**: up to two initials taken from the name after stripping rank prefixes (AKBP, Brigjen Pol, Brigjen TNI, Kombes Pol, Irjen Pol.), shown on a neutral token background.

Logo images also need the white or light chip described above.

## Attribution (required)

CC BY and CC BY-SA images legally require credit. Public-domain and CC0 images get the same credit for consistency.

- **Detail drawer:** show small muted text under the image.
  - Photo: `Foto: <artist>, <license>, Wikimedia Commons`
  - Logo: `Logo: <artist>, <license>, Wikimedia Commons`
  - Link the text, or at least "Wikimedia Commons", to `source_url`, the Commons file page. That page holds the full license and author details. This is why the migration also stores `*_source_url`.
- **Lists and register rows:** small avatars there need no inline credit, as long as the drawer, or a "Kredit gambar" page or footer, carries it.
- **No edits beyond crop and resize.** Never recolour, add overlays to or distort emblems.

Portraits keep the head and shoulders: full width with the top kept for tall sources, full height centred for wide ones. Four full-body shots have a hand-set crop (`PORTRAIT_CROPS` in `scripts/avatars/build.py`: abdul-muti, arrmanatha-nasir, suyudi-ario-seto, diaz-hendropriyono), and the six hand-set faces in `recrop.py` reuse their face centre.

## How to refresh

The fetch was a one-off scripted pass over the Wikidata and Commons APIs. Repeat it like this:

1. **Match people.** For each official, search Wikidata (`wbsearchentities`, languages id and en) and keep only `P31=Q5` items. Accept a match only when the description, `P39` positions, `P27` citizenship, party or the image file name clearly fit the person's position. **If in doubt, skip.** A wrong face on a government dashboard is worse than none.
2. **Find images.**
   - Photos: take the person's `P18`.
   - Logos: take `P154`, then `P158` or `P94`. If the institution's item has none, search Commons (namespace 6) for the official logo or emblem file, preferring the newest dated version.
3. **Get metadata.** Call `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=256&titles=File:<name>`. Read `LicenseShortName` and `Artist`.
   - Accept only CC0, Public domain / PD-*, CC BY and CC BY-SA.
   - Send `User-Agent: BakomCOMINT/0.1 (internal dashboard; contact admin@bakom.test)`.
   - Make at most 1 request per second.
4. **Convert.** Download `thumburl`, convert with Pillow to 160×160 WebP as described under Files, and check each file is under 20 KB.
5. **Portraits.** `python -I scripts/avatars/build.py portraits [cache_dir]` makes the 480×600 files for every official in `avatars.json` and adds their `portrait` paths. It needs Pillow and fetches each Commons file at 960px under the same User-Agent and rate limit. A new official photo needs its portrait too: the profile header expects it.
6. **Update and review.** Update `data/seed/avatars.json`. Look over a contact sheet of every image before committing, to catch wrong faces and bad crops.

New officials in a later edition only need their row added. Files are keyed by slug or abbr, so existing images stay valid.
