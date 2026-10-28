import { notFound } from "next/navigation";
import { auditView } from "@/lib/audit";
import { fmtWindow } from "@/lib/live";
import { getIssueDetail } from "@/lib/queries/issues";
import { listLiveIssueArticles } from "@/lib/queries/live";
import { issueSeries, type PageRange } from "@/lib/queries/range";
import { getViralConfig } from "@/lib/settings";
import { IssuePeriodView } from "./IssuePeriodView";
import type { QueryState } from "./model";

const ARTICLE_LIMIT = 20;

/** /isu/[key] in range mode: the issue's VM over the period and its articles. Callers ran requireUser(). */
export async function IssuePeriod({ page, issueKey, sp, userId }: { page: PageRange; issueKey: string; sp: QueryState; userId: string }) {
  const { span } = page;
  const [detail, vm, cfg, live] = await Promise.all([
    getIssueDetail(span.to, issueKey),
    issueSeries(span),
    getViralConfig(),
    listLiveIssueArticles(issueKey, page.window, ARTICLE_LIMIT),
  ]);
  if (!detail) notFound();
  await auditView(userId, `/isu/${issueKey}`, { from: span.from, to: span.to });

  return (
    <IssuePeriodView
      state={page.state}
      span={span}
      issue={detail.issue}
      s={vm.issues.find((i) => i.key === issueKey)}
      cfg={cfg}
      live={live}
      windowLabel={fmtWindow(page.window)}
      sp={sp}
    />
  );
}
