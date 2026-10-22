# Bakom COMINT — Design System

Binding contract for every screen. Re-read before each page. Tokens live in `web/src/app/globals.css` (CSS custom properties mapped to Tailwind utilities). Components live in `web/src/components/ui/` (import from the barrel `@/components/ui`). A live gallery of every component in every state runs at `/design` in development (not linked, 404 in production). Reference screenshots: `docs/design/screens/`.

## 1. Point of view

**An editorial intelligence briefing.** It is not a control room. Senior government communicators open it at 06.30 on a phone or a laptop and need one conclusion, the few numbers behind it, and the evidence on demand. The page reads like the front of a well-edited morning brief:

- **Calm light canvas.** Warm paper (`--bg`) → white cards → cream callouts. Depth comes from these three surfaces and hairlines, not from heavy shadows.
- **Navy authority.** The navigation is a navy column carrying the official seal (Hollis's dark rail, in Bakom's navy). Navy is also the primary action. In dark theme the seal-rim gold takes over as the action colour.
- **Gold used sparingly.** Rim gold `#E4BF75` highlights on navy (nav eyebrow, active item in dark, focus ring in dark). PDF gold `#B8912F` is for lines and marks on light, never body text. Gold text uses `--gold-fg`.
- **Numbers set large.** Every figure is Figtree with tabular numerals (`.num`). Headline numbers are 32–40px, weight 500, tight tracking (Northbeam). The data supplies the visual interest; nothing is added for decoration.
- **One question per screen.** Layer 1 = one takeaway sentence + at most 4 numbers. Layer 2 = detail on click (drawer or page). Layer 3 = evidence and provenance inside the detail.

### Reference DNA (hallmark study, image mode)

| Reference | What we take | What we leave |
|---|---|---|
| **Hollis** (overview) | Headline sentence with one emphasised phrase; 4-number row; one chart per section with a subtitle ("Weekly through Oct 17 · all entities"); "needs a second look" table with a tinted flagged row; suggestion box on a tinted panel; dark nav column with a light pill for the active item | The red left rail on the flagged KPI/row (we tint instead); sans numbers (we use mono) |
| **Approva** (approvals) | Inbox list with status chips and SLA counts next to the page title; approval chain as connected step nodes (initials + decision + time); decision buttons with keyboard hints; audit log as an immutable, mono, hash-chained list | Neo-brutalist hard offset shadows, thick black borders, mint paper (wrong register for a ministry) |
| **Northbeam** (analytics) | KPI band: one surface split by hairlines, label above, big mono number, small delta; section header = sentence-case title left + mono meta right; heatmap on a single-hue sequential ramp with a gradient legend; provenance footer in mono ("synced 2 min ago · 24,680 records") | Electric blue accent; uppercase mono on every label (we keep mono for numbers, datelines and provenance only) |

## 2. Colour tokens

Use the utility (left) or the variable. Never hardcode hex in components. Light is the default; dark is opt-in (`theme` cookie → `<html data-theme="dark">`, no flash). Both themes are designed: dark is navy-black paper with gold actions, not an inversion. The `dark:` variant follows `data-theme`, not the OS setting.

| Utility | Var | Light | Dark | Use |
|---|---|---|---|---|
| `bg-bg` | `--bg` | #F5F3EE warm paper | #0A1424 | page canvas |
| `bg-surface` | `--surface` | #FFFFFF | #0F1E36 | cards, tables, drawers, inputs |
| `bg-surface-2` | `--surface-2` | #F7F1E3 cream | #142744 | takeaway / suggestion panels only |
| `bg-sunken` | `--sunken` | #EDF0F3 | #0C192E | wells, hover fill, skeleton, segmented track |
| `border-line` / `-strong` | `--line` / `--line-strong` | #DDE2E7 / #C9D0D6 | #213656 / #2D4669 | hairlines / input borders, table header rule |
| `text-fg` | `--fg` | #0E1B2E | #E8EDF4 | body, numbers |
| `text-fg-muted` | `--fg-muted` | #46546A | #B1BDCC | secondary text, labels |
| `text-fg-subtle` | `--fg-subtle` | #5B6878 | #94A3B8 | captions, eyebrows, meta, placeholders (≥ 4.97:1 on every surface) |
| `bg-brand` / `text-on-brand` | `--brand` | #112A4F navy / white | #E4BF75 gold / #0A1424 | primary button, active tab, count badges |
| `bg-nav` … | `--nav-*` | navy #112A4F, fg white, muted #B7C3D4, accent #E4BF75, active cream #F7F1E3 + navy text | #081325, active gold + navy text | sidebar, rail, mobile sheet, login brand panel |
| `text-gold-fg` / `bg-gold-soft` | `--gold*` | #7A5C12 / #F5EBCF (mark #B8912F) | #EBCB8B / gold 16% | Sedang, Waspada, Perlu diselaraskan, Ditinjau |
| `text-positive-fg` / `bg-positive-soft` | `--positive*` | #2C625C / #DDEEEB (mark teal #40817A) | #7CC8BE / teal 16% | **positive sentiment only**: positif, sejalan, improving, Terbit |
| `text-negative-fg` / `bg-negative-soft` | `--negative*` | #A01D18 / #F9E0DE (mark red #BA231D) | #F58D86 / red 16% | **negative only**: negatif, menekan, Tinggi, Siaga |
| `bg-negative-strong` | `--negative-strong` | #BA231D (6.3:1 with white) | #C23A33 (5.3:1) | solid fills with white text: Krisis chip, danger button |
| `text-neutral-fg` / `bg-neutral-soft` | `--neutral*` | #46546A / #ECEFF2 | #B1BDCC / slate 14% | netral, Rendah, Draf |
| `bg-neutral` / `neutral-mark` | `--neutral` / `--neutral-mark` | #C9D0D6 fill / #8A96A3 mark | #6B7D95 / #7F8B99 | grey **fill** only next to a direct label; lines/dots use `--neutral-mark` (3:1) |
| `ring` | `--ring` | navy | rim gold | focus outline; on navy surfaces use `focus-visible:outline-nav-accent` |

All text/background pairs are WCAG AA (≥ 4.5:1, measured). Raw `--gold` (#B8912F) is 2.95:1 on white: never text, never a 1px line on white. Selection, caret, `accent-color` and scrollbars are themed in `globals.css`.

## 3. Typography

- **Figtree** (UI, prose, numbers) + **Geist Mono** (datelines, provenance, `.meta`), the same pair as OLRANGE OS. Two families, self-hosted via `next/font`. No third.
- Scale (px / line-height): `text-xs` 12/16 · `text-sm` 13/18 · `text-base` 15/22 · `text-md` 17/24 · `text-lg` 20/28 · `text-xl` 24/32 · `text-2xl` 30/36 · `text-3xl` 38/44. **Nothing below 12px**, including chart ticks, legends and chips.
- Headings are never italic. Emphasis = weight, semantic colour, or a drawn underline.

| Role | How | Spec |
|---|---|---|
| Eyebrow (the question / context) | `.eyebrow` | 12px Figtree 700, uppercase, 0.08em, `fg-subtle`. Once per page header or drawer; not above every card. |
| Takeaway headline (page h1) | `<PageHeader title>` → `.takeaway` | 24px → 30px (md), 700, −0.012em, balanced, max 44ch. A conclusion, not a label. |
| Takeaway emphasis | `<span className="hl-negative">` (`hl-positive`, `hl-gold`) | max **one** phrase per sentence; semantic colour + 2px underline; never italic |
| Section title | `<Card title>` / h2 | 17px 700 sentence case; subtitle `description` 13px `fg-subtle` |
| KPI number | `<KPI>` | Mono 32px → 40px (md), weight 500, −0.035em, unit in `fg-muted` |
| KPI label | `<KPI label>` | 13px Figtree 600 `fg-muted`, sentence case |
| Table header | `<Table>` | 12px Figtree 700 uppercase 0.06em `fg-subtle` |
| Table cell | `<Table>` | 15px (13px `dense`); numbers right-aligned in `.num` |
| Meta / dateline / provenance | `.meta` | 12px Mono 500 uppercase 0.04em tabular `fg-subtle`: "DATA S.D. 07.00 WIB · 1.284 ARTIKEL" |
| Caption / hint | `text-sm text-fg-subtle` | 13px |

- Weights: 400 body · 600 labels · 700 headings · 800–900 the COMINT wordmark only · KPI numbers 500 (mono reads heavy; don't bold it).
- Number format: always via `@/lib/format` (id-ID: `91,9` · `18.460` · `+12,3` · `20 Okt 2026, 07.30 WIB`). Every number on screen sits in `.num` (or a component that applies it).

## 4. Space, radius, elevation

**Spacing (4px base, not uniform).** Use 4/8/12/16/20/24/32/40/48/64. The rhythm is deliberate:

| Between | Gap |
|---|---|
| inside a group (label → value, chip row) | 4–12 |
| inside a card (header → body) | 20 (`mb-5`); card padding 16 → 24 (md) |
| cards in one section | 16–24 |
| sections on a page | 48 (`space-y-12`) |
| page header → content | 32 → 40 (md), closed by a hairline |
| main content | 16px gutters (mobile) / 32px (md+), max 1360px, top 24 → 40 |

More space above a heading than below it. Don't pad everything the same.

**Radius.** `--radius-sm` 6 (inputs, segmented items, tooltips, bar fills) · `--radius-md` 10 (buttons, cards, tables, KPI band, nav items) · `--radius-lg` 14 (dialogs, login card) · pill (status chips, deltas, count badges). Drawers are square-edged against the viewport.

**Elevation (layering).** `shadow-1` resting cards, inputs, buttons (offset 1px, soft) · `shadow-2` menus, popovers, primary-button hover, login card · `shadow-3` dialogs, drawers, toasts. Shadows are navy-tinted with an offset and a blur. Never zero-offset glows, never hard offset blocks. Z-order: content 0 · sticky table header 10 · top bar 20 · sidebar 30 · menus 40 · tooltips 50 · toasts 100 · `<dialog>` top layer.

## 5. Data visualisation

- **One chart per question, one legend per section** (`<SectionLegend>` above the chart group, never per card). Direct-label line ends when ≤ 3 series; label bar values directly.
- Forms: line (trend of VM / sentiment), horizontal bar or `<BarList>` (ranking), 100% stacked bar (pro/kontra/netral), heatmap grid (hour × day). No pies/donuts, 3D or dual axes.
- **Sentiment** is fixed: positif `--positive` · netral `--neutral` (fill, with a 2px `--surface` gap between stacked segments) or `--neutral-mark` (line/dot) · negatif `--negative`. Teal and red mean sentiment and nothing else.
- **Categorical** series use `--chart-1..5` in order (navy, gold, steel blue, plum, slate). No teal or red in the categorical set. CVD-checked (protan/deutan/tritan simulated, min ΔE 14.8 light / 12.4 dark); every mark ≥ 3:1 on its surface. Max 5 categories; more → group as "Lainnya". `--chart-6` is a deprecated alias of `--chart-5`.
- **Tier** (VM): Rendah `--neutral-mark` · Sedang `--chart-2` gold · Tinggi `--negative`. Thresholds 55 / 72 as dashed reference lines in `--line-strong` with a 12px label.
- **Level**: Waspada gold soft · Siaga negative soft · Krisis `--negative-strong` solid.
- **Sequential** (density, hour × day): `--seq-1..6`, one navy ramp (light → dark in light theme, dark → light in dark theme).
- **VM heatmap**: each cell in its tier hue, same as the bar meter: `--heat-{grey,gold,red}-1 → -2` across the tier range, hard hue change at 55 / 72. Legend = one 0–100 bar with the thresholds ticked; cell values printed with the ink (black/white) that passes AA.
- Axes: 12px `.num` ticks in `--fg-subtle`, horizontal gridlines only in `--chart-grid`, no axis lines. Percent and VM axes fixed 0–100.
- Tooltips: `bg-surface` + `shadow-2`, id-ID values, WIB time.
- Every chart has a text alternative (the takeaway above it or an `aria-label` summary), a skeleton while loading, an error state with retry, and "Belum ada data" when empty.
- `<Sparkline>`: pure SVG, no axes, 1.5px `currentColor`, last point dotted; `label` is required.

## 6. Components (props in `docs/CONTRACT.md` §7; additions below are optional and backwards-compatible)

| Component | Use | Added (optional) |
|---|---|---|
| `Button` / `ButtonLink` / `buttonClass` | primary navy (gold in dark) · secondary outline · ghost · danger (`negative-strong`); sm 36px / md 40px | `loading` (spinner, disabled, `aria-busy`); `Spinner` export |
| `Chip` + `TierChip`, `LevelChip`, `AlignmentChip`, `SentimentChip`, `BriefStatusChip` | filled/tinted pill, 24px, 12px bold, dot or icon + text | — |
| `Card` | section container; `tone` default / cream / sunken | `description` (subtitle), `meta` (mono, right) |
| `KPI` / `KPIRow` | KPIRow = one hairline band (2 cols mobile, odd last cell spans; one row from 1024) | `tone="alert"` (the one number that needs action: tinted surface + red value), `animate` (count-up, default on) |
| `Table` | sticky surface header, hairline rows, no zebra, row hover, whole-row link + focus ring | `rowTone` (`"negative" \| "gold"`): tint rows that need a second look; keep a chip in the row too |
| `Tabs` | URL-synced | `variant="segmented"` for compact filters in a card/table header |
| `Drawer` | layer-2 detail; right panel ≥ 768, bottom sheet < 768; GSAP slide in/out | — |
| `Dialog` | confirmations only (destructive, irreversible) | — |
| `EmptyState` | dashed well + icon + title + why + next step | `tone="error"` (role=alert, retry action) |
| `Skeleton` / `PageSkeleton` | shimmer placeholders mirroring the final layout | — |
| `Tooltip` | CSS-only; 400ms hover delay, instant on focus | — |
| `PageHeader` | masthead: eyebrow + chips · takeaway h1 · description · actions, closed by a hairline | `meta` (mono dateline) |
| `SectionLegend`, `Sparkline`, `BarList`, `useToast` | as in CONTRACT | — |
| `Reveal`, `CountUp` (new) | motion primitives (see §8) | — |

## 7. Interaction states (every interactive element)

| State | Treatment |
|---|---|
| hover | fill shifts one step (`surface → sunken`, `brand → brand-hover`), 120ms; links/rows never move |
| focus-visible | 2px `--ring` outline, offset 2px, appears instantly (never transitioned). On navy: `outline-nav-accent`. Table rows: ring around the whole row. |
| active (pressed) | 1px `translate-y` on buttons; fill one step deeper (`active:bg-line`) on ghost/rows; shadows drop |
| disabled | 50% opacity, `pointer-events: none` / `not-allowed`, real `disabled` attribute |
| loading | `Button loading` (spinner replaces icon, label stays) · `Skeleton` for content · never a centred spinner over content |
| error | inline `role="alert"` message under the field or as `EmptyState tone="error"`; field `aria-invalid` (red border + faint red fill); focus returns to the field to fix |
| selected / current | nav: cream pill + navy text (gold pill in dark) · tabs: 2px brand underline or raised segment · `aria-current` set |
| empty | `EmptyState`: what's missing, why, what happens next. Inline empty value: `—` with `title="Belum ada data"`. Never invent numbers. |

Touch targets ≥ 40px (nav items 44px). Inputs: `bg-surface`, `border-line-strong`, typed text `text-fg`, placeholder `text-fg-subtle`, labels always visible above the field.

## 8. Motion (GSAP via `@/lib/motion`, client components only)

**Thesis:** the one authored moment is the brief "arriving": headline numbers count up once. Everything else is feedback and continuity. Product pages never make people watch choreography.

| Token | Value | Use |
|---|---|---|
| `--dur-fast` / `DUR.fast` | 120ms | hover, press, tooltip, menu |
| `--dur-normal` / `DUR.normal` | 200ms | dialog, toast, backdrop |
| `--dur-slow` / `DUR.slow` | 320ms | section entrance |
| drawer in / out | 280ms / 160ms | exit faster than entrance |
| count-up | 900ms | KPI numbers |
| `--ease-out` / `EASE.out` (expo.out) | entrances, state changes |
| `--ease-in` / `EASE.in` | exits |
| `--ease-in-out` | shimmer, swaps |

What animates:
- **KPI count-up**: automatic in `<KPI>` for numeric values (`animate={false}` to opt out). Server renders the final text; width is reserved, so nothing shifts.
- **Section entrance stagger**: wrap a group that appears as a set in `<Reveal>` (children rise 8px + fade, 40ms stagger, ≤ 300ms total). Never wrap the page h1 (it's the LCP) and don't wrap every section.
- **Drawer/sheet slide**: built into `<Drawer>` and the mobile nav. **Dialog** rises in (CSS). **Toast** slides up (CSS). **Skeleton** shimmer (`.shimmer`, transform-only). **Chip/row/button hover**: colour transitions only.
- Compositor-only: `transform`, `opacity` (plus colour transitions on hover). Never width/height/top/left/margin.
- `prefers-reduced-motion: reduce`: every helper is a no-op, content is visible immediately, CSS durations collapse. Hidden-until-hydrated elements (`[data-motion="reveal"] > *`, `[data-countup]`) have a 700ms CSS safety net, so they appear even if JS never runs, and are always visible in print.
- Helpers: `revealChildren(el)`, `countUp(el, to, format, finalText)`, `slideIn(el, "right"|"bottom"|"left")`, `slideOut(el, from, done)`, `prefersReducedMotion()`. Import `gsap` nowhere else.

## 9. States & patterns

- **Loading**: route `loading.tsx` uses `PageSkeleton` (masthead → KPI band → chart + side). Sections loading separately use `Skeleton` shaped like the final content.
- **Empty**: `EmptyState` with a reason ("Data masuk setiap pagi; pilih edisi lain di bilah atas."). Charts show it inside the chart frame.
- **Error**: `EmptyState tone="error"` + "Coba lagi" button; route errors use `(app)/error.tsx`. Messages name the problem and the recovery, in Bahasa Indonesia.
- **Provenance**: every detail shows its source in `.meta` (PDF + page, outlet + time, "data s.d. … WIB").

## 10. Page templates

**Hari Ini (`/`)** answers "Apa yang harus saya tahu pagi ini?"
1. `PageHeader`: eyebrow "Brief pagi · Senin, 20 Oktober 2026", takeaway with one `hl-*` phrase, `meta` "Data s.d. 07.00 WIB", level chip, action Unduh PDF.
2. `KPIRow` ≤ 4 (one may be `tone="alert"`).
3. One chart card (VM trend, 7 days): title + `description` + `SectionLegend` + `meta` source.
4. "Perlu perhatian" `Table` with `rowTone` for issues whose level rose; row → Drawer.
5. Cream `Card` "Arahan P1": action, actors, timing.
Desktop grid: chart 2/3 + Arahan 1/3; table full width below. **Mobile "Brief pagi"** (< 768): one column: takeaway → KPI 2×2 band → perlu perhatian as stacked rows (name + chips, then numbers) → Arahan P1 → chart collapsed to sparklines.

**List + detail (`/isu`, `/tokoh`, `/media`, `/program`)** → PageHeader → URL filters (`Tabs`, segmented for in-card filters) → sortable `Table` or `BarList` → row opens `Drawer` (`?item=`; 560px, `lg` 760px) or the full page on mobile. Detail order: summary sentence → ≤ 4 numbers → trend → analysis / do's / don'ts → evidence with provenance.

**Editor with version diff (`/laporan/[id]`)** ≥ 1024: two columns. Left = the document (sections, 68ch measure). Right rail (320px, sticky) = `BriefStatusChip`, approval chain, version history, actions (Simpan · Ajukan · Setujui · Terbitkan; one primary at a time). Approval chain (Approva): vertical list of steps, each a 32px initials circle (filled `positive-soft` approved, `gold-soft` pending, `negative-soft` rejected, dashed outline for future), name, decision, `.meta` time, joined by a 1px `--line-strong` connector. Version diff: inline, removed text `bg-negative-soft` + strikethrough, added text `bg-positive-soft` + underline, never colour alone. Published = read-only with a tinted lock banner (`bg-surface-2` + lock icon), not a rail. < 1024: rail content moves above the document, actions in a sticky bottom bar.

**Approval inbox (`/laporan`)** PageHeader title states the queue ("3 brief menunggu persetujuan Anda") with count chips beside the eyebrow. Rows: title, kind, `BriefStatusChip`, submitter, `.meta` age; overdue age in `text-negative-fg` + "lewat" label. Segmented tabs: Menunggu saya · Semua · Terbit.

**Admin table / health (`/admin/*`)** PageHeader with a factual sentence ("12 pengguna aktif, 2 tanpa MFA") → filter bar → `Table dense` → row actions in a menu → destructive actions confirm in a `Dialog` and are audited. Audit log: dense mono table (time, actor, action, target, short hash), chain status shown above it as a chip ("Rantai utuh · 1.204 entri" positive / "Rantai rusak di #n" negative-strong). Health: one `KPIRow` (sources OK, last run, failed runs) + a sources table with status chips; stale = gold, failed = negative.

## 11. Layout & responsive (verify at 320, 375, 768, 1024, 1440, 1920)

| Width | Navigation | Content |
|---|---|---|
| ≥ 1280 | navy sidebar 272px: full brand block (seal + eyebrow + COMINT + subtitle), labels | gutters 32px, max 1360px |
| 768–1279 | **rail 76px**: seal only, icons, labels as hover/focus tips (still in the a11y tree) | gutters 32px |
| < 768 | no sidebar. Top bar: menu button · seal + COMINT · search · avatar. Menu opens the navy nav as a **left sheet** (plus edition picker + theme below 640). | gutters 16px |

- Top bar (60px, sticky, translucent paper): edition picker · search pill with `⌘K` / `Ctrl K` hint (Cmd/Ctrl+K opens the palette) · notifications · theme toggle · profile.
- No horizontal page scroll at any width (`overflow-x: clip` on html/body). Wide tables scroll inside their own container or hide low-priority columns (`hidden md:table-cell`). Grids use `minmax(0,1fr)`; flex children that hold text get `min-w-0`.
- The sidebar never stacks above content (the old app's biggest failure).

## 12. Do / Don't

Do
- One takeaway sentence per screen, written as a conclusion ("Isu MBG naik ke Siaga; 64% percakapan kontra.").
- Max 4 KPIs in layer 1. Each number appears **once** per screen.
- Filters, tabs, sort, selected item and edition (`?d=`) in the URL.
- Show provenance inside detail views. Officials, institutions and outlets by name; private citizens never.
- Pair colour with text or an icon, every time.

Don't
- **No coloured left/right border rails** to mark status or category. Use a filled chip, a tinted surface, or a dot.
- No emoji icons (`lucide-react` only, 16px dense / 20px nav, `aria-hidden` unless standalone).
- No text below 12px. No dark text on dark surfaces. No italic headings.
- No repeated numbers, no legend per card, no pies, no gradient blobs or gradient text, no glass decoration, no hard offset shadows.
- No uniform card grids without hierarchy, no wall of KPIs, no eyebrow above every card.
- No mono as a costume: mono is for numbers, datelines and provenance.
- No invented numbers, quotes or survey figures. Missing → "Belum ada data".
