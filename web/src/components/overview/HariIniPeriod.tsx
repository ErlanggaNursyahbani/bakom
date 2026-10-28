import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import type { QueryState } from "@/components/issues/model";
import { periodIssueHref } from "@/components/issues/period";
import { first } from "@/lib/page";
import type { PageRange } from "@/lib/queries/range";
import { HariIniPeriodView } from "./HariIniPeriodView";
import { hariIniPeriodData } from "./period-data";
import { GeoSection } from "./Sections";

/** Hari Ini (/) in range mode: the period at a glance. Callers ran requireUser(). */
export async function HariIniPeriod({ page, sp }: { page: PageRange; sp: QueryState }) {
  const data = await hariIniPeriodData(page);
  return (
    <HariIniPeriodView
      data={data}
      sp={sp}
      geo={
        <Suspense fallback={<Skeleton className="h-[32rem] w-full rounded-[var(--radius-lg)]" />}>
          <GeoSection
            win={page.window}
            hot={data.vm.issues}
            initialLayer={first(sp.peta)}
            issueHrefs={Object.fromEntries(data.vm.issues.map((s) => [s.key, periodIssueHref(s.key, sp)]))}
          />
        </Suspense>
      }
    />
  );
}
