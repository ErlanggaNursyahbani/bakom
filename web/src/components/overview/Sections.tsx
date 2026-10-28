import { AssignButton } from "@/components/org/AssignButton";
import type { IssueRow } from "@/components/issues/model";
import type { LiveWindow } from "@/lib/live";
import { getIssueDrivers } from "@/lib/queries/live";
import { getProvinceMap } from "@/lib/queries/geo";
import { getCriticalIssueNotes } from "@/lib/queries/overview";
import type { ViralConfig } from "@/lib/viral";
import { MAP_LAYERS, RECS } from "./limits";
import { CriticalIssuesView, GeoSectionView } from "./views";

// The views live in ./views (pure, shared with the OLR build); these server components load their data.
export { TOP_ISSUES, topByVm } from "./limits";
export { DetailPanel, KeyFindings, ViralTop } from "./views";

/* ---------- Geo-spatial ---------- */

/**
 * "Sebaran isu & sentimen per provinsi" for a window (day or range). `hot` = issues hottest first; the first
 * MAP_LAYERS with located articles become layer chips. Callers ran requireUser().
 */
export async function GeoSection({
  win,
  hot,
  initialLayer,
  issueHrefs,
}: {
  win: LiveWindow;
  hot: readonly { key: string; label: string }[];
  initialLayer?: string;
  issueHrefs: Record<string, string>;
}) {
  const data = await getProvinceMap(win, hot.slice(0, MAP_LAYERS));
  return <GeoSectionView data={data} win={win} initialLayer={initialLayer} issueHrefs={issueHrefs} />;
}

/* ---------- Isu kritis · analisis & rekomendasi ---------- */

/** One tab per top issue: key article, meter + kontra, analysis bullets, three recommendations with Tugaskan. */
export async function CriticalIssues({ rows, date, win, cfg }: { rows: IssueRow[]; date: string; win: LiveWindow; cfg: ViralConfig }) {
  const [notes, drivers] = await Promise.all([
    getCriticalIssueNotes(
      date,
      rows.map((r) => r.key),
      RECS,
    ),
    Promise.all(rows.map((r) => getIssueDrivers(r.key, win))),
  ]);
  return <CriticalIssuesView rows={rows} date={date} cfg={cfg} notes={notes} drivers={drivers} assign={(p) => <AssignButton {...p} />} />;
}
