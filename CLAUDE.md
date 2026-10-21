# Bakom COMINT

Production rebuild of Bakom RI's communication-intelligence dashboard. Standalone project: own git repo (local only, never push), own Postgres DB `bakom_dev`. Read `docs/CONTRACT.md` and `DESIGN.md` before changing code.

## Coding standard: ponytail

Use the `ponytail` skill (level: full) for every coding task in this repo: write the smallest change that fully solves the task, with no speculative abstractions, no unused options, and no new dependency when a few lines will do. Before reporting a task done, run the `ponytail-review` skill on your own changes and fix what it finds. Fixing a ponytail finding never means dropping required behaviour: auth checks, audit logging, input validation, error handling and tests stay.

## Brand assets

Official Bakom logos, supplied by the client: `web/public/brand/bakom-seal.png` (round seal, 756×756) and `web/public/brand/bakom-lockup.png` (seal + "Badan Komunikasi Pemerintah · Republik Indonesia", 669×298). Use the lockup on the login page and in the PDF report header. Use the seal in the sidebar and as the favicon/app icon. Always render them with `next/image` and explicit width/height, never recolour or crop them, and give them alt text "Badan Komunikasi Pemerintah Republik Indonesia". Colours sampled from the logo: navy `#112A4F` (the same as the brand token) and seal-rim gold `#E4BF75`. Use the rim gold for highlights on navy; the darker PDF gold `#B8912F` stays for text and lines on light backgrounds.

Sidebar brand block (top-left, required). Reference image: `docs/reference/sidebar-brand.png`. The seal sits on the left. Stacked beside it:
1. an eyebrow "BAKOM RI · KEDEPUTIAN I": small, uppercase, letter-spaced, accent colour;
2. a wordmark "COMINT": large, heavy weight;
3. a subtitle "Communication Intelligence Command Center": regular weight, muted, wrapping over two lines.
The block links to `/`. On a collapsed or mobile sidebar it shrinks to the seal alone. Keep text ≥12px and AA contrast in both themes.

## Design pipeline (all UI work)

DESIGN.md is the binding design contract, and a design-lead agent is upgrading it while features are being built, so re-read it before each page. Build every page with the `impeccable` skill (shape → layout → typeset → animate). Use motion through `web/src/lib/motion.ts` (GSAP; a no-op under prefers-reduced-motion): section entrance stagger, KPI count-up, drawer slide. Animate transform/opacity only. Before reporting a page done, run `hallmark` in audit mode against it and fix what it finds. Charts follow the `dataviz` skill and the DESIGN.md data-viz rules.
