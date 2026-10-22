import { ArrowRight } from "lucide-react";
import { ButtonLink, Drawer, EmptyState, InterimSentimentInfo, LevelChip, PendingSentiment, TierChip } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { IssueDetail } from "@/lib/queries/issues";
import { KIND_LABEL, collectSources, isInterimSentiment, issueHref } from "./model";
import { ChangeNote, IssueNumbers, SourceList } from "./parts";

/** Layer 2 for an issue row (/?isu= and /isu?item=): summary, 4 numbers, why it changed, analysis. */
export function IssueDrawer({ detail, date, closeHref }: { detail: IssueDetail; date: string; closeHref: string }) {
  const { issue, snapshot: s } = detail;
  return (
    <Drawer
      closeHref={closeHref}
      eyebrow={`${KIND_LABEL[issue.kind]} · ${fmtDate(date)}`}
      title={issue.name}
      headerExtra={
        s && (
          <>
            {s.level ? <LevelChip level={s.level} /> : s.kontraPct === null && <PendingSentiment />}
            <TierChip tier={s.tier} />
            {isInterimSentiment(s) && <InterimSentimentInfo align="end" />}
          </>
        )
      }
      footer={
        <ButtonLink href={issueHref(issue.key, date)} icon={<ArrowRight aria-hidden className="size-4" />}>
          Buka halaman isu
        </ButtonLink>
      }
    >
      {!s ? (
        <EmptyState description="Isu ini tidak tercatat di edisi yang dipilih." />
      ) : (
        <div className="space-y-6">
          {s.summary && <p className="text-base text-fg">{s.summary}</p>}
          <IssueNumbers row={s} />
          <section aria-labelledby="dr-change">
            <h3 id="dr-change" className="mb-2 text-base font-bold text-fg">
              Kenapa berubah
            </h3>
            <ChangeNote row={s} />
          </section>
          {detail.analysis.length > 0 && (
            <section aria-labelledby="dr-analysis">
              <h3 id="dr-analysis" className="mb-2 text-base font-bold text-fg">
                Analisis
              </h3>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg-muted">
                {detail.analysis.slice(0, 3).map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="dr-src">
            <h3 id="dr-src" className="mb-2 text-base font-bold text-fg">
              Sumber
            </h3>
            <SourceList sources={collectSources([s.provenance])} />
          </section>
        </div>
      )}
    </Drawer>
  );
}
