import { listLiveByIssue } from "@/lib/queries/live";
import { listKeyArticles } from "@/lib/queries/media";
import { articleSentiment, listDailyRecommendations } from "@/lib/queries/overview";
import { issueSeries } from "@/lib/queries/range";
import { KEY_ARTICLES, LIVE_ISSUES, heatSpan } from "./limits";
import { AnalysisStepView, EvidenceStepView, MapStepView, MediaStepView, SentimentStepView, type DetailContext } from "./views";

// The Detail panels' views live in ./views (pure, shared with the OLR build); these server components load their data.
export { MeterStep, SummaryStep, TableStep, type DetailContext } from "./views";

/* 2 ---------- Media monitoring ---------- */

export async function MediaStep({ ctx }: { ctx: DetailContext }) {
  const groups = ctx.volume.total ? (await listLiveByIssue(ctx.win, 2)).slice(0, LIVE_ISSUES) : [];
  return <MediaStepView ctx={ctx} groups={groups} />;
}

/* 3 ---------- Peta isu · Viral Meter ---------- */

export async function MapStep({ ctx }: { ctx: DetailContext }) {
  return <MapStepView ctx={ctx} vm={await issueSeries(heatSpan(ctx.date))} />;
}

/* 4 ---------- Sentimen ---------- */

export async function SentimentStep({ ctx }: { ctx: DetailContext }) {
  return <SentimentStepView ctx={ctx} counts={await articleSentiment(ctx.win)} />;
}

/* 6 ---------- Analisis & rekomendasi ---------- */

export async function AnalysisStep({ ctx }: { ctx: DetailContext }) {
  return <AnalysisStepView ctx={ctx} recs={await listDailyRecommendations(ctx.date)} />;
}

/* 8 ---------- Bukti ---------- */

export async function EvidenceStep({ ctx }: { ctx: DetailContext }) {
  return <EvidenceStepView ctx={ctx} articles={(await listKeyArticles(ctx.date)).slice(0, KEY_ARTICLES)} />;
}
