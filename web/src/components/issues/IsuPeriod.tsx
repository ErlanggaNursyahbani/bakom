import { issueSeries, type PageRange } from "@/lib/queries/range";
import { IsuPeriodView } from "./IsuPeriodView";
import type { QueryState } from "./model";

/** /isu "Daftar isu" step in range mode: one row per issue with period aggregates. Callers ran requireUser(). */
export async function IsuPeriod({ page, sp }: { page: PageRange; sp: QueryState }) {
  return <IsuPeriodView vm={await issueSeries(page.span)} span={page.span} coverage={page.coverage} sp={sp} />;
}
