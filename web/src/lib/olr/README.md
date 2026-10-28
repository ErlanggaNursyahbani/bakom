# OLR pattern: how to add a page

Brief: `~/bakom-db/OLR_FULL_BRIEF.md`. Two builds from one codebase:

- **iMac build** (default): the production server pages, plus the JSON API under `src/app/api/olr/**`. Only this build touches the DB.
- **Vercel OLR build** (`next.config.ts` `OLR_TEST`): `pageExtensions: ["olr.tsx", "olr.ts"]`, so only `page.olr.tsx`, `layout.olr.tsx`, `loading.olr.tsx`, `error.olr.tsx` and `not-found.olr.tsx` are routes. There is no `proxy.ts` and no `instrumentation.ts` on this build. Every `/api/*` call is rewritten to the iMac (`…ts.net:10000/olrtest/api/*`), including `/api/search`, `/api/notifications`, `/api/shell` and `/api/laporan/*`. Every page is static and renders in the browser.

## Steps for one page (example: `/kl`)

1. **Types**: append a `// ---- K/L Watch (/kl) ----` section at the end of `src/lib/olr/types.ts` with `OlrKl` (the GET payload) and the request/response types of any actions. Use `Json<T>` for anything that holds a `Date`. Don't edit other sections.
2. **GET route**: `src/app/api/olr/kl/route.ts`.
   - Start with `const user = await getApiUser({ capability })`; return 401 JSON when there is no user.
   - Return 403 or 404 JSON where the server page would call `notFound()` or fail `requireCapability()`.
   - Call the **same** query functions the server page uses (`lib/queries/*`), and pass the same constants.
   - `rangeParams(req)` (in `lib/olr/data.ts`) reads `?d=`, `?r=`, `?from=` and `?to=`; `resolvePageRange(params)` resolves them.
   - Return the payload with `olrJson(req, body)`, which gzips it. Budget: about 40 KB gzipped. Send numbers, not geometry, and lazy-load drawer detail the way the overview loads province headlines (`/api/olr/overview/headlines`).
   - Don't include the shell in the payload; it has its own call.
3. **Mutations**: `src/app/api/olr/actions/<name>/route.ts` (POST, JSON in and out).
   - Do the same auth, zod validation and audit (`writeAudit`) as the server action. When the logic lives inside a `"use server"` file, move it into a `lib/` function that both the action and the route call.
   - Example: `api/olr/actions/notifications`.
4. **Page**: `src/app/(app)/kl/page.olr.tsx`, next to the existing `page.tsx`.
   - Start it with `"use client"`. No server imports: only `import type` from `lib/queries/*` and other `server-only` modules.
   - `const sp = useSearchParams(); const q = useOlr<OlrKl>(\`/api/olr/kl${rangeQuery(sp)}\`);`
   - While `q.data === undefined`, render `<PageSkeleton />`. After that, `q.data` keeps the previous payload while a new URL loads, and `q.loading` tells you a load is running.
   - 401 sends the user to `/login?next=…` and 403/404 render the not-found page; `useOlr` handles both.
   - Change filters through the URL: use `router.push` or `<Link>` with the same query params as production. `useOlr` refetches when the path changes. Client-only view state that needs no data, such as `?p=` on /presiden, uses `router.replace` and is left out of the API path.
5. **Reuse components**. A client component that calls a server action can't run on Vercel because Vercel has no DB. Use one of these instead:
   - give it an optional prop or context with the production default. Examples: `ShellActionsContext`, `LoginForm submit`, `ProvinceMap loadHeadlines`.
   - or make a thin client copy under `src/components/olr/<page>/`.

   Server components can't be imported; redraw them from the payload. Production behaviour must not change.
6. Run `npx tsc --noEmit` and `npx eslint <touched files>`. To check the Vercel build locally, run `VERCEL=1 BAKOM_OLR_TEST=1 npx next build`. You first have to remove the `outputFileTracingExcludes` line temporarily, because Turbopack rejects `../.git` outside Vercel. Restore it before you commit.

## Client helpers (`src/lib/olr/client/`)

- `useOlr<T>(path | null)`: GET with an in-memory SWR cache keyed by URL (fresh for 30 s, then shown and refetched). It keeps the previous data while loading. It returns `{ data, loading, error, reload }`.
- `invalidateOlr(prefix?)`: marks cached payloads stale after a mutation; mounted pages refetch.
- `olrPost<T>(path, body)`: POST JSON. It redirects on 401 and throws `OlrHttpError(status, message)` for any other non-2xx.
- `useOlrPost()`: the same call with production-style feedback: an error toast, an optional success toast and `opts.invalidate`.
- `core.ts`: `olrFetch` (the timed fetch used by everything above) and the timing store behind `components/olr/TimingBadge.tsx`. The badge sits at the bottom left and shows the last call's ms and KB; click it to hide it.

## Shell context

`src/components/olr/OlrAppShell.tsx`, mounted by `src/app/(app)/layout.olr.tsx`, renders the production Sidebar, TopBar, AlertStrip and CommandPalette from `GET /api/olr/shell` (`OlrShell`).

- The shell is fetched once. When the picker selects another date it is fetched again, through `ShellDataProvider`'s `fetcher`.
- `useOlrShell()` returns the `OlrShell` (`me` with `isAdmin`/`canProfile`/`canDraft`, `editions`, `running`, `unread`, `snapshot`), or null while loading.
- Pages render in parallel with the shell. Don't wait for the shell; put what the page needs in its own payload.
- `/admin/*` 404s for non-admins in the shell; admin API routes must still check the capability themselves.
- The page title comes from `lib/nav.ts` `pageTitle()`.

Auth pages: `(auth)/login/page.olr.tsx` posts to `/api/olr/login` and reads `/api/olr/auth-mode`. The MFA pages redirect to /login, because the OLR test server runs in demo mode.
