import "server-only";
import type { NextRequest } from "next/server";
import { highestLevel, isIssueKey } from "@/components/issues/model";
import { hariIniPeriodData } from "@/components/overview/period-data";
import { KEY_ARTICLES, LIVE_ISSUES, MAP_LAYERS, RECS, TOP_ISSUES, heatSpan, topByVm } from "@/components/overview/limits";
import { getIssueDetail } from "@/lib/queries/issues";
import { assignedUnits } from "@/lib/queries/org";
import type { SessionUser } from "@/lib/auth";
import { can, canOpenSystemArea } from "@/lib/auth/capabilities";
import { getRunning } from "@/lib/edition";
import { fmtTime } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import { publishedOn } from "@/lib/queries/daily-reports";
import { listCompleteDays, listEditionDays } from "@/lib/queries/editions";
import { ALL_LAYER, type GeoHeadline } from "@/lib/geo/mentions";
import { getProvinceMap, type ProvinceMapData } from "@/lib/queries/geo";
import { getIssueDrivers, getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import { listKeyArticles } from "@/lib/queries/media";
import { unreadCount } from "@/lib/queries/notifications";
import { articleSentiment, getCriticalIssueNotes, getOverview, listDailyRecommendations } from "@/lib/queries/overview";
import { getPresidenWatch } from "@/lib/queries/presiden";
import { issueSeries, resolvePageRange, type PageRange } from "@/lib/queries/range";
import { shellSnapshot } from "@/lib/queries/shell";
import { fmtSpan, rangeLabel, selectedEdition } from "@/lib/range";
import { editionDayLong } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
export { olrJson } from "./http";
import type { OlrMe, OlrOverview, OlrOverviewDay, OlrOverviewIsu, OlrOverviewRange, OlrPresidenPage, OlrShell } from "./types";

/**
 * Builds the /api/olr/* payloads with the same queries and constants as the server pages
 * (app/(app)/page.tsx, presiden/page.tsx, components/overview/*, AppShell). Callers ran getApiUser().
 */

// Same numbers as (app)/page.tsx (OUTLETS) and components/overview/views.
const OUTLETS = 8;

type Params = Record<string, string | undefined>;

/** The page-range params of a request (?d= / ?r= / ?from&to), as resolvePageRange and selectedEdition take them. */
export function rangeParams(req: NextRequest): Params {
  const sp = req.nextUrl.searchParams;
  return { d: sp.get("d") ?? undefined, r: sp.get("r") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined };
}

export function me(user: SessionUser): OlrMe {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isAdmin: canOpenSystemArea(user),
    canProfile: can(user, "profiling_aktor"),
    canDraft: can(user, "buat_draf_laporan"),
  };
}

/** AppShell's data for the date in `params`. */
export async function shell(user: SessionUser, params: Params): Promise<OlrShell> {
  const [days, complete, running, unread] = await Promise.all([listEditionDays(), listCompleteDays(), getRunning(), unreadCount(user.id)]);
  const full = new Set(complete);
  const editions = days.map((e) => ({ ...e, complete: full.has(e.date) }));
  const selected = selectedEdition(
    new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])),
    editions.map((e) => e.date),
  );
  const snapshot = selected ? await shellSnapshot(selected) : null;
  return { me: me(user), editions, running, unread, snapshot } as OlrShell;
}

/** Command Overview for the URL's day or range (`params` as resolvePageRange takes them). */
export async function overviewPage(user: SessionUser, params: Params): Promise<OlrOverview> {
  const page = await resolvePageRange(params);
  if (!page) return { day: null, range: null };
  if (page.state.mode === "range") return { day: null, range: (await overviewRange(page)) as unknown as OlrOverview["range"] };
  return { day: (await overviewDay(user, page, page.state.date)) as unknown as OlrOverview["day"], range: null };
}

/** HariIniPeriod's data + its GeoSection map (page.window, the hottest issues of the period). */
async function overviewRange(page: PageRange): Promise<OlrOverviewRange> {
  const data = await hariIniPeriodData(page);
  const map = await getProvinceMap(page.window, data.vm.issues.slice(0, MAP_LAYERS));
  return { ...data, map: stripHeadlines(map) };
}

/** Numbers only: shapes ship in the client bundle, headlines come from /api/olr/overview/headlines on a click. */
const stripHeadlines = (map: ProvinceMapData): ProvinceMapData => ({
  ...map,
  layers: map.layers.map((l) => ({ ...l, provinces: l.provinces.map((p) => ({ ...p, headlines: [] })) })),
});

/** Command Overview, day mode: everything (app)/page.tsx renders for `date`. Null when the edition has no overview. */
async function overviewDay(user: SessionUser, page: PageRange, date: string): Promise<OlrOverviewDay | null> {
  const [raw, cfg, running, win, reports] = await Promise.all([
    getOverview(date),
    getViralConfig(),
    getRunning(),
    getLiveWindow(date),
    publishedOn(date),
  ]);
  if (!raw) return null;
  // No Δ from the previous edition's VM when it was made by the other method (a printed vm_prev still counts).
  const issues = raw.prevComparable ? raw.issues : raw.issues.map((r) => (r.vmPrev !== null ? r : { ...r, vmBefore: null, delta: null }));
  const overview = { ...raw, issues };
  const top = topByVm(issues, TOP_ISSUES);

  const [volume, map, notes, drivers, vmSeries, sentiment, recommendations, keyArticles] = await Promise.all([
    getOutletVolume(win, OUTLETS),
    getProvinceMap(win, top.slice(0, MAP_LAYERS)),
    getCriticalIssueNotes(
      date,
      top.map((r) => r.key),
      RECS,
    ),
    Promise.all(top.map(async (r) => [r.key, await getIssueDrivers(r.key, win)] as const)),
    issueSeries(heatSpan(date)),
    articleSentiment(win),
    listDailyRecommendations(date),
    listKeyArticles(date),
  ]);
  const liveByIssue = volume.total ? (await listLiveByIssue(win, 2)).slice(0, LIVE_ISSUES) : [];
  // AssignButton reads assignedUnits(editionDate) per card: the arahan date and each recommendation's edition.
  const assignDates = new Set([overview.arahanDate, ...Object.values(notes.recs).flatMap((rs) => rs.map((r) => r.editionDate))].filter((x): x is string => !!x));
  const assigned = Object.fromEntries(await Promise.all([...assignDates].map(async (d) => [d, await assignedUnits(d)] as const)));
  const isRunning = running?.date === date;
  return {
    date,
    latest: page.latest,
    first: page.first,
    dateline: isRunning ? editionDayLong(date, running) : `${editionDayLong(date, running)} · data s.d. ${fmtTime(raw.edition.asOf)}`,
    status: raw.edition.statusLevel ?? highestLevel(issues),
    highTier: issues.filter((r) => r.tier === "red").length,
    overview,
    topKeys: top.map((r) => r.key),
    cfg,
    window: win,
    assigned,
    canAssign: can(user, "tugaskan_aksi"),
    reports,
    map: stripHeadlines(map),
    critical: { notes, drivers: Object.fromEntries(drivers) },
    detail: {
      volume,
      liveByIssue,
      heatSpan: heatSpan(date),
      vmSeries,
      sentiment,
      recommendations,
      keyArticles: keyArticles.slice(0, KEY_ARTICLES),
    },
  };
}

/** The ?isu= drawer of Command Overview: getIssueDetail for the edition (null for an unknown key). No audit (the page audits). */
export async function overviewIsu(d: string | undefined, key: string): Promise<OlrOverviewIsu | null> {
  const page = await resolvePageRange(d ? { d } : {});
  if (page?.state.mode !== "day") return null;
  return { detail: (isIssueKey(key) ? await getIssueDetail(page.state.date, key) : null) as OlrOverviewIsu["detail"] };
}

/** The province drawer's "Berita terbaru" for one map layer (ALL_LAYER or an issue key) of the overview's day or range. */
export async function mapHeadlines(params: Params, layer: string, province: string): Promise<GeoHeadline[] | null> {
  const page = await resolvePageRange(params);
  if (!page) return null;
  const win = page.state.mode === "day" ? await getLiveWindow(page.state.date) : page.window;
  // geoLayers() builds an issue layer from that issue's articles alone, so the label passed here does not matter.
  const map = await getProvinceMap(win, layer === ALL_LAYER ? [] : [{ key: layer, label: layer }]);
  return map.layers.find((l) => l.key === layer)?.provinces.find((p) => p.key === province)?.headlines ?? null;
}

/** President Watch for the URL's day or range. Null when there are no editions. */
export async function presidenPage(params: Params): Promise<OlrPresidenPage | null> {
  const range = await resolvePageRange(params);
  if (!range) return null;
  const data = await getPresidenWatch(range);
  return {
    range,
    dateline: `${rangeLabel(range.state)} · berita ${fmtWindow(data.window)}`,
    spanLabel: fmtSpan(range.span.from, range.span.to),
    data,
  };
}
