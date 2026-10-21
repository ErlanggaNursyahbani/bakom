# Bakom COMINT — Design System

Read this before any UI work. Tokens live in `web/src/app/globals.css` (CSS custom properties, mapped to Tailwind utilities). Components live in `web/src/components/ui/` — use them before writing new markup.

## Direction

**"Briefing room, not control room."** A calm, editorial intelligence brief for senior government communicators who open it at 06.30 on a phone or a laptop. Swiss/editorial structure (strong type hierarchy, generous whitespace, a disciplined grid) with Bakom's navy + gold identity and a cream panel surface borrowed from the client's PDF briefs. Data is the decoration: no gradients, no blobs, no glass.

References: Kombai **Hollis** (headline sentence + 4 KPIs + one chart + "perlu perhatian" table + suggestion box), **Approva** (approval inbox, approval chain, audit log), **Northbeam** (clean KPI row, heatmap).

Every screen answers exactly one question. Layer 1 = one takeaway sentence + at most 4 numbers. Layer 2 = detail on click (drawer or page). Layer 3 = evidence and sources inside the detail.

## Color tokens

Use the Tailwind utility (left) or the CSS variable. Never hardcode hex in components.

| Utility | Var | Light | Dark | Use |
|---|---|---|---|---|
| `bg-bg` | `--bg` | #F5F3EE | #0A1424 | page background |
| `bg-surface` | `--surface` | #FFFFFF | #0F1E36 | cards, tables, drawers |
| `bg-surface-2` | `--surface-2` | #F7F1E3 (cream) | #142744 | takeaway panel, suggestion box, callouts |
| `bg-sunken` | `--sunken` | #EDF0F3 | #0C192E | table header, inputs, wells |
| `border-line` / `border-line-strong` | `--line` / `--line-strong` | #DDE2E7 / #C9D0D6 | #213656 / #2D4669 | hairlines, dividers |
| `text-fg` | `--fg` | #0E1B2E | #E8EDF4 | body text |
| `text-fg-muted` | `--fg-muted` | #46546A | #B1BDCC | secondary text |
| `text-fg-subtle` | `--fg-subtle` | #5B6878 | #94A3B8 | captions, eyebrows, placeholders |
| `bg-brand` / `text-on-brand` | `--brand` | #112A4F navy | #E4BF75 seal-rim gold | primary action, active nav |
| `text-gold-fg` / `bg-gold-soft` | `--gold*` | #7A5C12 / #F5EBCF (PDF gold #B8912F) | #EBCB8B / rim gold 16% | tier "Sedang", Waspada, "perlu diselaraskan" |
| `text-positive-fg` / `bg-positive-soft` | `--positive*` | #2C625C / #DDEEEB (teal #40817A) | #7CC8BE / teal 16% | positif, sejalan, improving |
| `text-negative-fg` / `bg-negative-soft` | `--negative*` | #A01D18 / #F9E0DE (red #BA231D) | #F58D86 / red 16% | negatif, menekan, tier "Tinggi", Siaga/Krisis |
| `text-neutral-fg` / `bg-neutral-soft` | `--neutral*` | #46546A / #ECEFF2 (grey #C9D0D6) | #B1BDCC / slate 14% | netral, tier "Rendah" |
| `ring` | `--ring` | navy | light gold | focus outline (2px, offset 2px) |

All text/background pairs above are WCAG AA (≥ 4.5:1, measured). Raw `--gold` (#B8912F) is only 2.95:1 on white: never use it for text or thin lines; use `--gold-fg` for text and `--chart-2` for chart marks.

**Brand assets:** official seal `web/public/brand/bakom-seal.png` (sidebar, favicon via `src/app/icon.png`) and lockup `bakom-lockup.png` (login page, PDF header), rendered with `next/image` at explicit sizes via `<BrandMark>` / `<BrandLockup>` (`components/shell/BrandMark.tsx`). Never recolour or crop; alt text "Badan Komunikasi Pemerintah Republik Indonesia". Rim gold #E4BF75 is for highlights on navy; PDF gold #B8912F for lines/text on light.

**Theme:** light is the default. Dark is opt-in via the toggle, stored in the `theme` cookie and applied server-side as `<html data-theme="dark">` (no flash).

## Typography

- **Nunito** (UI, prose) and **JetBrains Mono** (numbers only), self-hosted via `next/font`. Two families, no more.
- Every number in a KPI, table, chart axis or chip uses the `.num` utility (mono + tabular numerals).
- Scale (px / line-height): `text-xs` 12/16 · `text-sm` 13/18 · `text-base` 15/22 · `text-md` 17/24 · `text-lg` 20/28 · `text-xl` 24/32 · `text-2xl` 30/36 · `text-3xl` 38/44.
- **Nothing below 12px**, ever (including chart ticks and legends).
- Takeaway sentence: `text-xl md:text-2xl`, weight 700, max ~70ch, `text-fg`. Page title (h1) is the takeaway; the question it answers sits above it as an `.eyebrow`.
- Eyebrow: `.eyebrow` (12px, 700, uppercase, 0.08em tracking, `fg-subtle`).
- Weights: 400 body, 600 labels/table headers, 700 headings, 800 KPI values only.
- Number format: always via `web/src/lib/format.ts` (id-ID: `91,9` · `18.460` · `+12,3` · `20 Okt 2026, 07.30 WIB`).

## Spacing, radius, elevation, motion

- Spacing: 4px base. Use 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64. Rhythm is intentional: 32–48 between sections, 16–24 inside cards, 8–12 within groups. Don't give everything the same padding.
- Radius: `--radius-sm` 6 (chips, inputs, small buttons) · `--radius-md` 10 (buttons, cards) · `--radius-lg` 14 (drawers, dialogs, hero panel) · pill for status chips.
- Elevation: `shadow-1` cards at rest (hairline + barely-there shadow) · `shadow-2` popovers, menus, sticky headers · `shadow-3` dialogs/drawers. Depth comes from the cream panel vs white cards vs page bg, not heavy shadows.
- Motion: `--dur-fast` 120ms (hover, press) · `--dur-normal` 200ms (drawer, tabs, toasts) · `--dur-slow` 320ms (page-level reveals). Easing `--ease-out` for entrances, `--ease-in-out` for state swaps. Animate only `transform`, `opacity`, `clip-path`. Everything respects `prefers-reduced-motion` (globals.css kills durations).

## Status chips (filled chip or tinted surface — never a colored left border)

Use `<Chip>` / helper chips in `components/ui/Chip.tsx`.

| Domain | Value | Look | Label |
|---|---|---|---|
| VM tier | grey (≤55) | neutral soft + dot | `VM 48 · Rendah` |
| | gold (55–72) | gold soft + dot | `VM 66 · Sedang` |
| | red (>72) | negative soft + dot | `VM 81 · Tinggi` |
| Level | waspada (L1) | gold soft, shield icon | `Waspada` |
| | siaga (L2) | negative soft, shield icon | `Siaga` |
| | krisis (L3) | **solid** negative, white text | `Krisis` |
| Alignment | sejalan | positive soft | `Sejalan` |
| | perlu_diselaraskan | gold soft | `Perlu diselaraskan` |
| | menekan | negative soft | `Menekan` |
| | netral | neutral soft | `Netral` |
| Sentiment | positif / netral / negatif | positive / neutral / negative soft | |
| Brief | draft / in_review / published | neutral / gold / positive soft | `Draf` / `Ditinjau` / `Terbit` |

Color is never the only signal: every chip has a text label (and the tier chip shows the number).

## Charts (Recharts, client components)

- One chart per question. Prefer: line (trend of VM / sentiment), horizontal bar (ranking), stacked 100% bar (pro/kontra/netral), heatmap grid (Northbeam-style, hour × day). No pies/donuts, no 3D, no dual axes.
- **One legend per section** (`<SectionLegend>` above the chart group), never one per card. Direct-label lines at their end when ≤ 3 series.
- Sentiment colors are fixed: positif `--positive`, netral `--neutral`, negatif `--negative`. Categorical series use `--chart-1..6` in order. Tier thresholds (55, 72) appear as dashed reference lines in `--line-strong` with a 12px label.
- Axes: 12px `.num` ticks in `--fg-subtle`, grid `--chart-grid` horizontal only, no axis lines. Y axis for percentages 0–100 fixed; VM 0–100 fixed.
- Tooltips: surface + `shadow-2`, id-ID formatted values, WIB timestamps.
- Every chart has a text alternative (the takeaway sentence above it or an `aria-label` summary) and an empty state ("Belum ada data").
- Sparklines (`<Sparkline>`) are pure SVG, no axes, last point dotted, 1.5px stroke in `currentColor`.

## Components (see docs/CONTRACT.md for props)

Button (primary navy / secondary outline / ghost / danger; sizes sm, md) · Chip · Card · KPI · Table (sortable, sticky header) · Tabs (URL-synced) · Drawer/Sheet · Dialog · EmptyState · Skeleton · Tooltip · PageHeader · SectionLegend · Sparkline · BarList · Toast.

Rules:
- Interactive states are designed: hover = `bg-sunken` or brand-hover, active = 1px translate/darker, focus = 2px ring offset 2px, disabled = 50% opacity + not-allowed cursor. Touch targets ≥ 40px.
- Inputs: `bg-surface`, `border-line-strong`, typed text `text-fg`, placeholder `text-fg-subtle` (soft grey). Labels always visible above the field (no placeholder-as-label).
- Icons: `lucide-react` only, 16px in dense UI / 20px in nav, `aria-hidden` unless standalone (then `aria-label`). **No emoji as icons.**
- Tables: numbers right-aligned `.num`, text left; sticky header on `bg-sunken`; row hover `bg-sunken/60`; clicking a row opens the detail (layer 2).
- Empty values: `—` inline (with `title="Belum ada data"`), full sections use `<EmptyState>` with "Belum ada data". Never fabricate numbers, quotes or survey figures.

## Do / Don't

Do
- One takeaway sentence per screen, written as a conclusion ("Isu MBG naik ke Siaga; 64% percakapan kontra.").
- Max 4 KPIs in layer 1. Each number appears **once** per screen.
- Filters, tabs, selected date (`?d=YYYY-MM-DD`) in the URL.
- Show provenance (PDF + page, outlet + time) inside detail views.
- Officials, institutions and media outlets by name; private citizens never (no handles, no names — paraphrase).

Don't
- **No colored left-border rails** to mark status/category. Use a filled chip, tinted surface, or icon/dot.
- No emoji icons. No text below 12px. No dark text on dark surfaces.
- No legends per card, no repeated numbers, no gradient hero, no uniform card grids with no hierarchy.
- No "dashboard-by-numbers" walls of KPIs. If a number doesn't change a decision, it goes to layer 2.

## Page templates

**Hari Ini (`/`)** — answers "Apa yang harus saya tahu pagi ini?"
1. `PageHeader`: eyebrow "Brief pagi · Senin, 20 Oktober 2026 · data s.d. 07.00 WIB", takeaway sentence (h1), level chip, actions (Unduh PDF).
2. KPI row (≤ 4): e.g. isu Siaga, VM tertinggi, % kontra rata-rata, Score Narasi.
3. One chart (VM trend of top issues, 7 days) with one `SectionLegend`.
4. "Perlu perhatian" table (issues whose level/VM changed), row → drawer.
5. Cream suggestion box: Arahan P1 (action, actors, timing).
Mobile (< 768px): a single vertical "Brief pagi" — takeaway → KPIs as a 2×2 grid → perlu perhatian as stacked rows → Arahan P1. Chart collapses to sparklines.

**List + detail (`/isu`, `/tokoh`, `/media`, `/program`)** — PageHeader (takeaway) → URL filters/tabs → sortable Table or ranked list → row opens a Drawer (desktop, 560px) or full page (`/isu/[key]`, mobile). Detail order: summary sentence → ≤ 4 numbers → trend → analysis/do's/don'ts → evidence (articles, statements, provenance).

**Editor (`/laporan/[id]`)** — two columns ≥ 1024px: document (sections, markdown) left, right rail with status chip, approval chain (Approva style: avatar/initials, decision, time), version history, actions (Simpan, Ajukan, Setujui, Terbitkan). Published = read-only with lock banner (tinted surface, not a rail). Print view `/laporan/[id]/print` is A4, navy/gold header, watermark.

**Admin table (`/admin/*`)** — PageHeader with a factual sentence ("12 pengguna aktif, 2 tanpa MFA") → filter bar → dense Table (sticky header, 13px) → row actions in a menu → destructive actions confirm in a Dialog and are audited.

## Layout

- Desktop ≥ 1024: fixed sidebar 248px (navy text on surface, active item `bg-brand text-on-brand`), top bar 60px (edition picker, search ⌘K, bell, theme, profile). Content max-width 1360px, 32px gutters.
- < 1024: no sidebar; the top bar's menu button opens the same navigation in a sheet (plus edition picker and theme toggle below 640px).
- Mobile < 768: 16px gutters, no horizontal page scroll; tables become stacked rows or scroll inside their own container.
- Breakpoints to verify: 320, 375, 768, 1024, 1440, 1920.
