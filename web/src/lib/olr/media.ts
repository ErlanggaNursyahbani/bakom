import "server-only";
import { articleScope, lastNDays, seriesKeysFor } from "@/components/media/model";
import { chronoWindow, evidenceFilter, parseTopic } from "@/components/media/topic";
import { auditView } from "@/lib/audit";
import { getRunning } from "@/lib/edition";
import type { LiveWindow } from "@/lib/live";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import {
  getSeriesWindow,
  getSocialWatch,
  latestMediaEdition,
  listClusters,
  listIssueChronology,
  listIssueSentiment,
  listKeyArticles,
  listMediaScopes,
  listOutlets,
} from "@/lib/queries/media";
import { analyzeTopic, listEvidence, listHotKeywords } from "@/lib/queries/media-topic";
import { articleStats, resolvePageRange } from "@/lib/queries/range";
import { addDays, rangeParams } from "@/lib/range";
import { editionLabel } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import type { OlrMediaCurated, OlrMediaPage, OlrMediaTopic } from "./types";

/**
 * Media & Bukti (/media) payloads for /api/olr/media*, with the same queries and constants as
 * app/(app)/media/page.tsx. Callers ran getApiUser(). The page's server params (?cakupan= ?kronologi= ?bukti=
 * ?analisis=) are part of the request; the cluster drawer (?klaster=) is validated and audited by /api/olr/media/cluster.
 */

type Params = Record<string, string | undefined>;

// Same numbers as media/page.tsx.
const TREND_DAYS = 7;
const LIVE_OUTLETS = 12;
const LIVE_ISSUES = 6;
const WALL_PER_ISSUE = 2;
const SOCIAL_TOP = 5;
const WALL_ITEMS = 12;
const HOT_KEYWORDS = 8;
const HOT_WINDOW_MS = 24 * 3_600_000;

function newsWindow(days: string[], to: Date): LiveWindow {
  return { from: new Date(`${addDays(days[0], -1)}T07:00:00+07:00`), to };
}

async function loadTopic(sp: Params, w: LiveWindow, date: string, userId: string, view: Record<string, unknown>): Promise<OlrMediaTopic> {
  const query = parseTopic(sp.analisis);
  const [result, keywords, cfg] = await Promise.all([
    query?.ok ? analyzeTopic(w, query.terms, date) : null,
    listHotKeywords({ from: new Date(Math.max(w.from.getTime(), w.to.getTime() - HOT_WINDOW_MS)), to: w.to }, HOT_KEYWORDS),
    getViralConfig(),
  ]);
  if (query?.ok) await auditView(userId, "/media", { ...view, analisis: true });
  return { query, result, keywords, cfg };
}

async function loadCurated(clusterDate: string | null, outletDate: string | null, cakupan: string | undefined): Promise<OlrMediaCurated | null> {
  const scopes = await listMediaScopes(clusterDate, outletDate);
  if (scopes.length === 0) return null;
  const scope = cakupan && scopes.includes(cakupan) ? cakupan : scopes[0];
  const [clusters, outlets, allArticles] = await Promise.all([
    listClusters(clusterDate, scope),
    listOutlets(outletDate, scope),
    clusterDate ? listKeyArticles(clusterDate) : Promise.resolve([]),
  ]);
  return { scopes, scope, clusters, outlets, articles: allArticles.filter((a) => articleScope(a, scopes) === scope) };
}

/** /media for the URL's day or range. Null when there are no editions. */
export async function mediaPage(userId: string, sp: Params): Promise<OlrMediaPage | null> {
  const page = await resolvePageRange(sp);
  if (!page) return null;
  const wall = evidenceFilter(sp.bukti);

  if (page.state.mode === "range") {
    const { span } = page;
    const keep = rangeParams(page.state, page.latest);
    const [art, clusterDate, outletDate, sentiment, chronology, social, evidence, topic] = await Promise.all([
      articleStats(page, { outlets: LIVE_OUTLETS, issues: LIVE_ISSUES, perIssue: WALL_PER_ISSUE }),
      latestEditionWith("clusters", span.to),
      latestEditionWith("outlet_stats", span.to),
      listIssueSentiment(page.window),
      listIssueChronology(page.window, span.to),
      getSocialWatch(page.window, SOCIAL_TOP),
      listEvidence(page.window, wall, WALL_ITEMS),
      loadTopic(sp, page.window, span.to, userId, keep),
    ]);
    // The range view lists outlets and the per-day volume only: the per-issue article groups are not rendered.
    const { issues: _issues, ...stats } = art;
    void _issues;
    return {
      mode: "range",
      range: page,
      keep,
      art: stats,
      clusterDate,
      outletDate,
      sentiment,
      chronology,
      social,
      evidence,
      topic,
      curated: await loadCurated(clusterDate, outletDate, sp.cakupan),
    };
  }

  const date = page.state.date;
  const [clusterDate, outletDate, win] = await Promise.all([
    latestEditionWith("clusters", date),
    latestEditionWith("outlet_stats", date),
    getLiveWindow(date),
  ]);
  const weekWin = newsWindow(lastNDays(date, TREND_DAYS), win.to);
  const chronoDays = lastNDays(date, chronoWindow(sp.kronologi));
  const [curated, volume, liveGroups, sentiment, chronology, running, social, evidence, topic] = await Promise.all([
    loadCurated(clusterDate, outletDate, sp.cakupan),
    getOutletVolume(win, LIVE_OUTLETS),
    listLiveByIssue(win, WALL_PER_ISSUE),
    listIssueSentiment(weekWin),
    listIssueChronology(newsWindow(chronoDays, win.to), date),
    getRunning(),
    getSocialWatch(win, SOCIAL_TOP),
    listEvidence(win, wall, WALL_ITEMS),
    loadTopic(sp, weekWin, date, userId, { d: date }),
  ]);
  let series: Extract<OlrMediaPage, { mode: "day" }>["series"] = null;
  if (curated) {
    const keys = seriesKeysFor(curated.scope);
    const s = await getSeriesWindow([keys.score, keys.volume], date, TREND_DAYS);
    series = {
      score: s.points.get(keys.score) ?? [],
      volume: s.points.get(keys.volume) ?? [],
      scoreLabel: s.labels.get(keys.score)?.label ?? null,
      volumeLabel: s.labels.get(keys.volume)?.label ?? null,
      volumeUnit: s.labels.get(keys.volume)?.unit ?? null,
    };
  }
  return {
    mode: "day",
    range: page,
    date,
    window: win,
    clusterDate,
    outletDate,
    dayMeta: editionLabel(date, running, true),
    eyebrow: editionLabel(date, running),
    partialDay: running?.date === date ? date : null,
    volume,
    topIssue: liveGroups[0]?.label ?? null,
    sentiment,
    chronology,
    social,
    evidence,
    topic,
    curated,
    latestMedia: curated ? null : await latestMediaEdition(),
    series,
  };
}

/** The cluster drawer (?klaster=): exists in the selected scope's clusters (else null = 404); audited like the page. */
export async function mediaCluster(userId: string, sp: Params, klaster: string): Promise<boolean | null> {
  const page = await resolvePageRange(sp);
  if (!page) return null;
  const end = page.span.to;
  const [clusterDate, outletDate] = await Promise.all([latestEditionWith("clusters", end), latestEditionWith("outlet_stats", end)]);
  const scopes = await listMediaScopes(clusterDate, outletDate);
  if (scopes.length === 0) return null;
  const scope = sp.cakupan && scopes.includes(sp.cakupan) ? sp.cakupan : scopes[0];
  const cluster = (await listClusters(clusterDate, scope)).find((c) => c.key === klaster);
  if (!cluster) return null;
  const keep = page.state.mode === "range" ? rangeParams(page.state, page.latest) : { d: page.state.date };
  await auditView(userId, "/media", { ...keep, cluster: cluster.key });
  return true;
}
