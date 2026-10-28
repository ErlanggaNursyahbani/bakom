import "server-only";
import { gzipSync } from "node:zlib";
import { NextResponse, type NextRequest } from "next/server";
import { highestLevel } from "@/components/issues/model";
import type { SessionUser } from "@/lib/auth";
import { can, canOpenSystemArea } from "@/lib/auth/capabilities";
import { getRunning } from "@/lib/edition";
import { fmtTime } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import { publishedOn } from "@/lib/queries/daily-reports";
import { listCompleteDays, listEditionDays } from "@/lib/queries/editions";
import { ALL_LAYER, type GeoHeadline } from "@/lib/geo/mentions";
import { getProvinceMap } from "@/lib/queries/geo";
import { getIssueDrivers, getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import { listKeyArticles } from "@/lib/queries/media";
import { unreadCount } from "@/lib/queries/notifications";
import { articleSentiment, getCriticalIssueNotes, getOverview, listDailyRecommendations } from "@/lib/queries/overview";
import { getPresidenWatch } from "@/lib/queries/presiden";
import { issueSeries, resolvePageRange } from "@/lib/queries/range";
import { shellSnapshot } from "@/lib/queries/shell";
import { addDays, fmtSpan, rangeLabel, selectedEdition } from "@/lib/range";
import { editionDayLong } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import type { OlrMe, OlrOverviewDay, OlrPresidenPage, OlrShell } from "./types";

/**
 * Builds the /api/olr/* payloads with the same queries and constants as the server pages
 * (app/(app)/page.tsx, presiden/page.tsx, components/overview/*, AppShell). Callers ran getApiUser().
 */

// Same numbers as components/overview (Sections TOP_ISSUES/MAP_LAYERS/RECS, DetailPanels OUTLETS/LIVE_ISSUES/HEAT_DAYS/KEY_ARTICLES).
const TOP_ISSUES = 5;
const MAP_LAYERS = 4;
const RECS = 3;
const OUTLETS = 8;
const LIVE_ISSUES = 5;
const HEAT_DAYS = 7;
const KEY_ARTICLES = 8;

type Params = Record<string, string | undefined>;

/** JSON, gzipped when the client accepts it (next start does not compress route handler responses; payloads reach ~300 KB). */
export function olrJson(req: NextRequest, body: unknown): NextResponse {
  const json = JSON.stringify(body);
  if (!/\bgzip\b/.test(req.headers.get("accept-encoding") ?? ""))
    return new NextResponse(json, { headers: { "content-type": "application/json" } });
  return new NextResponse(gzipSync(json), {
    headers: { "content-type": "application/json", "content-encoding": "gzip", vary: "Accept-Encoding" },
  });
}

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

/** Command Overview, day mode (`?d=`; latest edition without it). Null when there are no editions. */
export async function overviewDay(d: string | undefined): Promise<OlrOverviewDay | null> {
  const page = await resolvePageRange(d ? { d } : {});
  if (page?.state.mode !== "day") return null;
  const date = page.state.date;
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
  const top = issues
    .filter((r) => r.vm !== null)
    .sort((a, b) => b.vm! - a.vm!)
    .slice(0, TOP_ISSUES);
  const heatSpan = { from: addDays(date, -(HEAT_DAYS - 1)), to: date };

  const [volume, map, notes, drivers, vmSeries, sentiment, recommendations, keyArticles] = await Promise.all([
    getOutletVolume(win, OUTLETS),
    getProvinceMap(win, top.slice(0, MAP_LAYERS)),
    getCriticalIssueNotes(
      date,
      top.map((r) => r.key),
      RECS,
    ),
    Promise.all(top.map(async (r) => [r.key, await getIssueDrivers(r.key, win)] as const)),
    issueSeries(heatSpan),
    articleSentiment(win),
    listDailyRecommendations(date),
    listKeyArticles(date),
  ]);
  const liveByIssue = volume.total ? (await listLiveByIssue(win, 2)).slice(0, LIVE_ISSUES) : [];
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
    reports,
    // Numbers only: shapes ship in the client bundle, headlines come from /api/olr/overview/headlines on a click.
    map: { ...map, layers: map.layers.map((l) => ({ ...l, provinces: l.provinces.map((p) => ({ ...p, headlines: [] })) })) },
    critical: { notes, drivers: Object.fromEntries(drivers) },
    detail: {
      volume,
      liveByIssue,
      heatSpan,
      vmSeries,
      sentiment,
      recommendations,
      keyArticles: keyArticles.slice(0, KEY_ARTICLES),
    },
  };
}

/** The province drawer's "Berita terbaru" for one map layer (ALL_LAYER or an issue key) of the overview's day. */
export async function mapHeadlines(d: string | undefined, layer: string, province: string): Promise<GeoHeadline[] | null> {
  const page = await resolvePageRange(d ? { d } : {});
  if (page?.state.mode !== "day") return null;
  // geoLayers() builds an issue layer from that issue's articles alone, so the label passed here does not matter.
  const map = await getProvinceMap(await getLiveWindow(page.state.date), layer === ALL_LAYER ? [] : [{ key: layer, label: layer }]);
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
