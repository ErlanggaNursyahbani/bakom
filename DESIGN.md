# Bakom COMINT — Design System

Binding contract for every screen. Re-read before each page. Tokens live in `web/src/app/globals.css` (CSS custom properties mapped to Tailwind utilities). Components live in `web/src/components/ui/` (import from the barrel `@/components/ui`); the app shell lives in `web/src/components/shell/`. A live gallery of every component in every state runs at `/design` in development (not linked, 404 in production).

## Provenance

The DNA below was extracted on **2026-10-22** (hallmark study, image + CSS mode) from the client's own previous COMINT dashboard, **https://bakom-ops-dashboard.space.fast/** (v4.0 local copy, v4.5 live), which this project rebuilds. The client asked for its look and menu to be carried over. What was taken: the command-center canvas and panel colours, the teal/gold/red/orange/blue/green palette, Nunito + Nunito Sans + JetBrains Mono, the numbered module sidebar, the top bar with `MODUL · …` eyebrow and status pills, the LIVE ALERT strip, the BLUF card, tinted KPI cards, numbered step pills and the split login. What was left behind (breaks our rules or was rejected): coloured side rails on cards and quotes, semicircle gauges, "CONTOH / DUMMY" chips and sample data, the vertical "BLUF" label, an unstoppable ticker, and every section that had no real data source (shown as "Sumber belum terhubung" instead). The reference copy is outside git (`~/Documents/ALVA/Project/bakom-reference/`) and contains citizen data: never copy files from it.

## 1. Point of view

**A night-shift command center, made legible.** Analysts at Kedeputian I keep COMINT open on a wide screen all day and check it on a phone in the morning. The page answers one question with a conclusion first (BLUF), then the few numbers behind it, then the evidence on demand.

- **Deep canvas, lit panels.** Near-black navy canvas (`--bg` #050C17) with a faint teal light from the top right and blue from the bottom left (`--atmosphere`). Panels (`--surface` #0B1828 → `--surface-2` #0E1E33, top-lit gradient `--panel`) sit on it with translucent steel hairlines (`--line`). Depth = surfaces + hairlines + soft shadow, not borders of colour.
- **Teal means "here / now / act".** Eyebrows, the active menu item, the primary button, focus rings and the BLUF frame are teal (`--accent` #2EC4B6). Active things carry a tinted fill and a soft teal glow (`--glow`), never a side rail.
- **Colour is semantic.** Red = alert, Siaga/Krisis, negative. Orange = escalation momentum (a status value such as SIAGA in the BLUF). Gold = Waspada / Sedang / caution chips. Green = positive. Blue = information / category 1. Slate = neutral.
- **Numbers in mono.** Every figure, date and time is JetBrains Mono, tabular. Headline numbers are big and coloured by their tier or tone.
- **Dark is the default; light is a full theme.** No cookie → dark. The light theme uses the same hues, darkened to AA on a cool paper canvas; the sidebar stays deep navy in both.

## 2. Colour tokens

Use the utility (left) or the variable. Never hardcode hex in components. `dark:` means `data-theme="dark"` (always set by the root layout, dark by default).

| Utility | Var | Dark (default) | Light | Use |
|---|---|---|---|---|
| `bg-bg` | `--bg` | #050C17 | #F2F5F8 | canvas (body also gets `--atmosphere`) |
| `bg-surface` | `--surface` | #0B1828 | #FFFFFF | panels, tables, inputs |
| `bg-surface-2` | `--surface-2` | #0E1E33 | #F7FAFC | raised panels: BLUF, drawers, dialogs, popovers, login card |
| `.bg-panel` | `--panel` | gradient #0E1E33→#0B1828 | white→#FBFCFD | default panel fill (Card, KPI, step strip) |
| `bg-sunken` | `--sunken` | #08131F | #E8EEF3 | wells, inputs (login), tracks, skeleton |
| `border-line` / `-strong` | `--line` / `--line-strong` | steel 13% / 24% | #D6DFE8 / #BAC7D4 | hairlines / input + table-head rules |
| `text-fg` / `-muted` / `-subtle` | `--fg*` | #E6EEF5 / #A9BACB / #8DA1B6 | #0B1A2A / #3D5166 / #4F6276 | body / secondary / captions, meta (all ≥ 4.5:1 on every surface incl. tints) |
| `bg-accent`, `text-accent-fg`, `bg-accent-soft`, `border-accent-line` | `--accent*` | #2EC4B6 / #5FD6CA / 12% / 36% | #13A396 / #096A62 / 10% / 42% | eyebrows, active nav, step pills, BLUF frame, focus |
| `bg-brand` / `text-on-brand` | `--brand` | teal #2EC4B6 / ink #04201D | #0B7A71 / white | primary button, active step number, count badges, avatar |
| `shadow-[var(--glow)]` | `--glow` | teal, offset 8px blur 24px | softer | active nav, BLUF, highlighted panel, KPI hover |
| `text-gold-fg` / `bg-gold-soft` / `border-gold` | `--gold*` | #E2C25A / 12% (mark #D4AF37) | #7A5C12 / #F7EED3 (mark #B8912F) | Waspada, Sedang, caution chips |
| `text-orange-fg` / `bg-orange-soft` | `--orange*` | #FFB070 / 12% (mark #E9741B) | #A34A0C / #FBE9DB | escalation momentum, BLUF status value |
| `text-blue-fg` / `bg-blue-soft` | `--blue*` | #8CC0F2 / 12% (mark #4C9BE8) | #22609F / #E3EEFA | information chips |
| `text-positive-fg` / `bg-positive-soft` | `--positive*` | #8BE0AD / 12% (mark #3BB273) | #1D7546 / #DFF3E8 | positive sentiment, sejalan, Terbit, improving |
| `text-negative-fg` / `bg-negative-soft` | `--negative*` | #FF8B87 / 13% (mark #EF3B36) | #B42420 / #FBE3E2 | negative, menekan, Tinggi, Siaga, LIVE ALERT |
| `bg-negative-strong` | `--negative-strong` | #C9302C (5.3:1 white) | #C42A25 | solid fills with white text: Krisis chip, danger button |
| `text-neutral-fg` / `bg-neutral-soft` / `neutral-mark` | `--neutral*` | #A9BACB / steel 10% / #7F93A8 | #3D5166 / #E8EDF2 / #7D8DA0 | netral, Rendah, Draf; lines/dots use `--neutral-mark` |
| `bg-nav` … | `--nav-*`, `--nav-grad` | #071322→#050C17, teal accent, active = teal 15% + white | #0C1F37→#0A1A2E (navy in light too) | sidebar, rail, mobile sheet |
| `ring` | `--ring` | teal | #0B7A71 | focus outline; on nav surfaces `focus-visible:outline-nav-accent` |

Raw marks (`--gold`, `--orange`, `--blue`, `--negative`, `--positive`, `--accent`) are for fills, dots and chart marks, not small text; text uses the `-fg` shade. Selection, caret, `accent-color` and scrollbars are themed in `globals.css`.

## 3. Typography

- **Nunito** (`font-display`, headings, labels, buttons, chips; 700–900) + **Nunito Sans** (`font-sans`, body) + **JetBrains Mono** (`font-mono`, `.num`, `.meta`: numbers, dates, times, provenance). Self-hosted via `next/font` in `app/layout.tsx`. No fourth family.
- Scale (px / line-height): `text-xs` 12/16 · `text-sm` 13/18 · `text-base` 15/22 · `text-md` 17/24 · `text-lg` 20/28 · `text-xl` 24/32 · `text-2xl` 30/36 · `text-3xl` 38/44. **Nothing below 12px.**
- Headings are never italic. h1–h4 are Nunito 800 by default (base layer).

| Role | How | Spec |
|---|---|---|
| Eyebrow | `.eyebrow` | Nunito 800, 12px, uppercase, 0.16em, `accent-fg`. Module eyebrow, BLUF dateline, panel kicker. Max one per block. |
| Group label | `.label-caps` | Nunito 800, 12px, uppercase, 0.14em, `fg-subtle`: nav groups, BLUF status label, table heads |
| Page conclusion (h1) | `BlufCard title` or `PageHeader title` (`.takeaway`) | Nunito 900, 20→24px (BLUF) / 24→30px (PageHeader), balanced. A conclusion, not a label. |
| Emphasis in a conclusion | `.hl-negative` / `.hl-positive` / `.hl-gold` | max one phrase, semantic colour + drawn underline |
| Panel title | `SectionPanel title` | Nunito 900, 17px, sentence case; `description` 13px `fg-subtle` |
| KPI value | `KpiCard` | JetBrains Mono 700, 30→34px, −0.03em, coloured by tone/tier; unit 13px `fg-subtle` |
| KPI label | `KpiCard label` | Nunito 800, 13px, `fg-muted` |
| Status value (BLUF) | `BlufCard status.value` | JetBrains Mono 800, 30px, uppercase, tone colour |
| Table header | `Table` | Nunito 800, 12px, uppercase, 0.12em, `fg-subtle` |
| Meta / provenance | `.meta` | JetBrains Mono 500, 12px, uppercase, 0.04em, `fg-subtle` |
| Status pill | `StatusChip` | Nunito 800, 12px, uppercase, 0.08em, dot + tinted fill + hue hairline |

Number format: always via `@/lib/format` (id-ID: `91,9` · `18.460` · `+12,3` · `20 Okt 2026, 07.30 WIB`), inside `.num` or a component that applies it.

## 4. Space, radius, elevation

Spacing on a 4px base: 4/8/12/16/20/24/32/40/48. Inside a group 4–12; panel padding 16 → 20 (md); cards in a row 12 → 16; sections 24–40; main gutters 16 (mobile) / 24 (md+), max 1440px.

Radius: `--radius-sm` 6 (inputs inside groups, tooltips, bar fills) · `--radius-md` 10 (buttons, nav items, inputs, list rows) · `--radius-lg` **14** (panels, KPI cards, BLUF, tables, dialogs, login card) · pill (chips, step pills, deltas).

Elevation: `shadow-1` resting panels · `shadow-2` menus, popovers · `shadow-3` dialogs, drawers · `--glow` for the active/highlighted thing only. Z-order: content 0 · sticky table head 10 · top bar 20 · sidebar 30 · menus 40 · tooltips 50 · toasts 100 · `<dialog>` top layer.

## 5. Shell

- **Sidebar** (`shell/Sidebar`, `NavLinks`, `BrandMark`): brand block (seal left; teal eyebrow "BAKOM RI · KEDEPUTIAN I" over two lines, COMINT wordmark, two-line subtitle; links to `/`), then **MODUL UTAMA** 1–8 (8 = Organisasi Deputi I) with a mono number badge on the right and a red dot on the icon when the module has a Siaga/Krisis signal on the selected date, then **SISTEM** (Knowledge Management, plus Pengguna, Log Audit, Kesehatan Sistem, Pengaturan for admins). Active = teal tinted fill + teal hairline + glow + teal icon. ≥ 1280: 256px with labels; 768–1279: 76px icon rail with tips; < 768: left sheet from the top-bar menu button.
- **Menu source of truth:** `web/src/lib/nav.ts` (`PRODUCT_NAV`, `SYSTEM_NAV`, `ADMIN_NAV`, `pageContext(pathname)`). Command palette, sidebar and top bar read it.
- **Top bar** (`shell/TopBar`, 68px, sticky, translucent canvas + blur), v4.3 order: menu (mobile) · module title (`pageTitle(path)`; a `<p>`, the page owns its h1; no eyebrow) · date chooser (`EditionPicker`, teal frame) · Cari (search icon + `⌘ K` kbd from 1024) · **status button** (`shell/StatusMenu`: dot + `SIAGA · 19 OKT` tinted by level, dot-only below 640) opening the popover "Status & info paket" (national level + note, edition/paket, data per, the running edition's freeze moment, live WIB clock with seconds; closes on outside click/Esc) · notifications · theme · avatar menu (name, email, role chip, Profil, Logout). Status, ticker and sidebar dots **follow the selected date** (`?d` or the range end) via `shell/ShellData` (`useShellSnapshot()`, data from `/api/shell?d=`).
- **Hotkeys**: `1`–`8` open the numbered modules (ignored while typing or with a dialog/popover open); `Ctrl/⌘ K` toggles the palette (groups Modul, Hasil pencarian, Profiling aktor, Report topik custom, Tanggal, Report cepat, Panduan, Sistem, Akun; pure list in `shell/commands.ts`).
- **LIVE ALERT strip** (`shell/AlertStrip`): under the top bar: the top 8 issues of every level on the selected date (dot by level, name coloured by VM tier, `VM 73,4 (Δ −1,3)`, level), then the edition label. Label block tone follows the most severe issue shown (red Siaga/Krisis, gold Waspada, neutral otherwise). Scrolls (GSAP `marquee`) only when it overflows; pauses on hover, focus and with its pause button; static and scrollable under reduced motion.

## 6. Components

| Component | Use (props) |
|---|---|
| `BlufCard` | Page opener: `eyebrow` (dateline), `chips`, `title` (conclusion, h1 by default, `headingLevel={2}` if the page has another h1), `children` (2–3 sentences), `status={{ label, value, tone, chip }}` (right column: e.g. "Status nasional" · "SIAGA" orange · `StatusChip` "L2 · 4 isu tinggi"), `meta`. Teal frame + glow + tint, no rail. |
| `KPI` (= `KpiCard`) / `KPIRow` | `label`, `value`, `unit`, `delta` + `good`, `hint`, `href`, `adornment`, `tone` (`default·alert·accent·gold·orange·blue·positive`) or `tier` (VM tier → colour). Tinted card per tone. `KPIRow` = grid of separate cards (2 cols mobile, one row ≥ 1024). Count-up on by default. Max 4 per row. |
| `StepTabs` | Numbered pills in a panel strip synced to `?<param>=` (old "Alur Daily Brief Lite"): `label` (visible eyebrow + aria name), `tabs`, `param`, `defaultValue`. The page renders the active step's panel. |
| `StatusChip` | Uppercase pill with dot: `tone` (`neutral·gold·positive·negative·negative-solid·brand·accent·orange·blue`). Header/top-bar status only. |
| `Chip` + `TierChip`, `LevelChip`, `AlignmentChip`, `SentimentChip`, `BriefStatusChip` | Tinted pill + hue hairline, Nunito 800, dot or icon + text. |
| `SectionPanel` (= `Card`) | Panel with title row: `title`, `eyebrow`, `description`, `meta`, `actions`, `tone` (`default` panel · `cream` = highlighted, teal tint + glow · `sunken`), `headingLevel`, `as`, `padded`. |
| `SourcePending` | "Sumber belum terhubung" note for an old-site section with no data source: `what`, `note`. Never fill with sample data. |
| `PageHeader` | Takeaway masthead for list/detail pages without a BLUF. |
| `Button` / `ButtonLink` | primary teal (dark ink) · secondary raised panel + hairline (teal on hover) · ghost (teal tint on hover) · danger. sm 36 / md 40. `loading`. |
| `Table` | Panel table, sticky head, hairline rows, teal-tint hover, whole-row link, `rowTone`, `dense`. |
| `Tabs` | URL-synced: `underline` (teal underline) · `segmented` · `steps` (use `StepTabs`). |
| `Drawer`, `Dialog`, `EmptyState`, `Skeleton`, `Tooltip`, `VmMeter`, `BarList`, `Sparkline`, `SectionLegend`, `FallbackNote`, `Reveal`, `CountUp` | As before; restyled through tokens. VM is always the bar meter (`VmMeter`), never a gauge. |

## 7. Module page composition

Every module page under `(app)` follows the same order; leave out what has no data.

1. **Opener**: `BlufCard` (dashboard modules: Command Overview, President Watch, K/L Watch) or `PageHeader` (lists, editors, admin). One h1 per page. The top bar already shows the module name; don't repeat it as the h1.
2. **Numbers**: one `KPIRow` of ≤ 4 `KPI`s with tones/tiers (VM → `tier`).
3. **Flow** (optional): `StepTabs` when the page is a sequence of views. Command Overview no longer uses it: it follows the v4.3 reading order (BLUF → peta provinsi → Viral Meter teratas → Temuan kunci → Isu kritis tabs → Arahan → collapsible "Detail" `<details>` panels with "Buka semua").
4. **Panels**: `SectionPanel`s in a 2-column grid on desktop (`grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]`, main left, actions/arahan right), one column below 1024. Prioritised actions (P1–P3) go in a `tone="cream"` panel with filled P-chips.
5. **Evidence**: tables / drawers with provenance in `.meta`.
6. **No source** → `SourcePending` in place of the panel body, or leave the section out.

Gaps: sections `space-y-6` (`md:space-y-8`); cards in a grid `gap-4`. Wrap groups that appear together in `<Reveal>` (never the h1).

## 8. Data visualisation

- **Categorical** `--chart-1..5`: blue, gold, plum, teal, slate (max 5; more → "Lainnya"). Green and red never mean a category.
- **Sentiment** fixed: positif `--positive` (green) · netral `--neutral` fill / `--neutral-mark` line · negatif `--negative` (red).
- **VM tier**: Rendah `--neutral-mark` · Sedang `--chart-2` gold · Tinggi `--negative`; thresholds 55 / 72 as dashed `--line-strong` references. VM heatmap `--heat-{grey,gold,red}-{1,2}` (mirrored in `components/overview/heat.ts`; keep both in sync, the test checks).
- **Level**: Waspada gold · Siaga red tint · Krisis `--negative-strong` solid.
- **Sequential** `--seq-1..6`: one blue ramp.
- Axes: 12px `.num` ticks `--fg-subtle`, horizontal grid `--chart-grid`, no axis lines; percent and VM axes fixed 0–100. Tooltips `bg-surface-2` + `shadow-2`. No pies, donuts, gauges, 3D or dual axes.
- Every chart has a text alternative, a skeleton, an error state with retry, and "Belum ada data" when empty.
- **Peta provinsi** (`overview/ProvinceMap`, Command Overview): choropleth of article counts in the sequential blue ramp (`--seq-1` = no article, the busiest band always `--seq-6`); bands are relative to the busiest province of the layer (1 and 10/25/50/75 %) and the legend prints their ranges. Sentiment is never a fill: net is written next to each count (n<10 not concluded). Neighbouring land `--line` at half opacity. Rank markers 1–5 are drawn in screen pixels (12px mono) and pushed apart with leader lines; below 600px map width only the "Provinsi paling disorot" list carries ranks.
- **Peta prioritas** (`programs/PriorityMap`, /program): the one exception to fixed axes. Net is symmetric (±50, widened in steps of 10 to fit), VM 25–95 widened to the data; gold dashed watch line at `tierGoldMin` labelled "VM 55 · ambang pantau"; top quadrants tinted `--negative-soft` / `--positive-soft`; marks = tinted circle + hue ring by net (±10 bands). Drawn at the container's real width (names placed without collisions, leader lines when moved); below 700px numbered bubbles + numbered legend, the same `#` as the table.

## 9. Interaction states

| State | Treatment |
|---|---|
| hover | fill one step (panel → teal tint, `brand → brand-hover`), hairline turns teal; 120ms colour only |
| focus-visible | 2px `--ring` outline, offset 2px, instant; on nav `outline-nav-accent`; table rows ring the whole row |
| active | 1px press on buttons; fill one step deeper |
| current | nav: teal tint + hairline + glow; tabs: teal underline; steps: filled number + tint; `aria-current` set |
| disabled / loading / error / empty | 50% + real `disabled` · `Button loading` / `Skeleton` · inline `role="alert"` / `EmptyState tone="error"` · `EmptyState` with the reason; `—` + `title="Belum ada data"` inline |

Touch targets ≥ 40px (nav 44px). Inputs: `bg-surface` (login: `bg-sunken`), `border-line-strong`, teal on hover/focus, typed text `text-fg`, placeholder `text-fg-subtle`, labels always visible.

## 10. Motion (GSAP only via `@/lib/motion`, client components)

One authored moment: the brief arriving (KPI count-up). Everything else is feedback.

- Helpers: `revealChildren`, `countUp`, `slideIn` / `slideOut` (drawer, sheet), `marquee` (LIVE ALERT; returns a tween to pause/play; null under reduced motion), `prefersReducedMotion`.
- Durations: 120 / 200 / 320ms, drawer 280 in / 160 out, count-up 900ms. Ease-out expo for entrances.
- Transform/opacity only. Under `prefers-reduced-motion` every helper is a no-op and the alert strip is static. No pulsing rings, no animated dashes.

## 11. Layout & responsive (verify at 320, 375, 768, 1024, 1440, 1920)

| Width | Navigation | Top bar |
|---|---|---|
| ≥ 1280 | sidebar 256px | title + date chooser + search (⌘K) + status button |
| 768–1279 | icon rail 76px | title + search icon + date chooser |
| < 768 | left sheet (menu button) | seal + title, search icon, bell, avatar; date chooser in the sheet below 640 |

No horizontal page scroll (`overflow-x: clip` on html/body). Wide tables scroll in their own container. Grids use `minmax(0,1fr)`; flex text children get `min-w-0`.

## 12. Do / Don't

Do: conclusion first · ≤ 4 KPIs per row · filters/tabs/steps/edition in the URL · provenance in detail views · officials, institutions and outlets by name, private citizens never · colour always paired with text or an icon.

Don't: coloured left/right border rails (use tint + glow, a filled chip or a dot) · gauges · emoji or unicode glyphs as icons (lucide or inline SVG) · text below 12px · dark text on dark · italic headings · invented numbers, quotes, survey figures or "contoh" data in product pages · mono as a costume for words (mono = numbers, dates, provenance, the console label) · pies, gradient text, glass decoration, hard offset shadows.
