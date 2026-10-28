import "server-only";
import { latestEditionWith } from "@/lib/queries/editions";
import { getOverview } from "@/lib/queries/overview";
import { articleStats, editionsIn, issueSeries, type PageRange } from "@/lib/queries/range";
import { getViralConfig } from "@/lib/settings";
import type { HariIniPeriodData } from "./HariIniPeriodView";

/** Everything Hari Ini shows in range mode except the province map (shared with the OLR JSON route). */
export async function hariIniPeriodData(page: PageRange): Promise<HariIniPeriodData> {
  const { span } = page;
  const [vm, art, eds, cfg, arahanDate] = await Promise.all([
    issueSeries(span),
    articleStats(page, { outlets: 1, issues: 0, perIssue: 1 }),
    editionsIn(span),
    getViralConfig(),
    latestEditionWith("arahan", span.to),
  ]);
  const arahan = arahanDate ? ((await getOverview(arahanDate))?.arahan ?? []) : [];
  return {
    page,
    vm,
    art: { total: art.total, tagged: art.tagged, perDay: art.perDay },
    eds: { curated: eds.filter((e) => e.kind === "curated").length, total: eds.length },
    cfg,
    arahan,
    arahanDate,
  };
}
