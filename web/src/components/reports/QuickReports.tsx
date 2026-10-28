import { Crown, Flag, Landmark, Sparkles, Zap, type LucideIcon } from "lucide-react";
import { SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { createQuickDraftAction } from "@/lib/reports/actions";
import { QUICK_REPORTS, type QuickId } from "@/lib/reports/quick";
import { ScrollIntoView } from "./ScrollIntoView";
import { SubmitButton } from "./SubmitButton";

const ICON: Record<QuickId, LucideIcon> = { daily: Sparkles, flash: Zap, presiden: Crown, program: Flag, kl: Landmark };

const fieldCls =
  "h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 text-sm text-fg hover:border-accent-line focus-visible:border-accent";

/**
 * "Generate cepat": the five report drafts of the old Generate Report module, each built from the edition's own data
 * and opened in the editor as a draft (4-eyes, versions and audit as any brief). `active` = ?cepat= from ⌘K.
 */
export function QuickReports({
  date,
  issues,
  active,
  action = createQuickDraftAction,
}: {
  date: string;
  issues: { key: string; name: string; vm: number | null }[];
  active: QuickId | null;
  /** Form action; the OLR build posts to its JSON route instead of the server action. */
  action?: (form: FormData) => void | Promise<void>;
}) {
  return (
    <SectionPanel title="Generate cepat" description={`Satu klik, satu draf dari data edisi ${fmtDate(date)}. Draf terbuka di editor untuk dilengkapi.`}>
      {active && <ScrollIntoView id={`cepat-${active}`} />}
      <ol className="-mx-2 space-y-1">
        {QUICK_REPORTS.map((q) => {
          const Icon = ICON[q.id];
          const on = q.id === active;
          const needsIssue = q.id === "flash";
          return (
            <li
              key={q.id}
              id={`cepat-${q.id}`}
              aria-current={on ? "true" : undefined}
              className={cn(
                "scroll-mt-28 rounded-[var(--radius-md)] border px-2 py-3 transition-[border-color,background-color] duration-[var(--dur-fast)]",
                on ? "border-accent-line bg-accent-soft shadow-[var(--glow)]" : "border-transparent hover:bg-sunken",
              )}
            >
              <div className="flex items-start gap-3">
                <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent-fg" />
                <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-2.5">
                  <div className="min-w-0 flex-[1_1_14rem]">
                    <h3 className="font-display text-base font-extrabold text-fg">{q.label}</h3>
                    <p className="text-sm text-fg-muted">{q.description}</p>
                  </div>
                  <form action={action} className={cn("flex flex-wrap items-center gap-2", needsIssue && "basis-full")}>
                    <input type="hidden" name="jenis" value={q.id} />
                    <input type="hidden" name="d" value={date} />
                    {needsIssue && (
                      <>
                        <label htmlFor="cepat-isu" className="sr-only">
                          Isu untuk Flash Report
                        </label>
                        <select id="cepat-isu" name="isu" required disabled={issues.length === 0} className={cn(fieldCls, "max-w-[16rem] flex-1")}>
                          {issues.map((i) => (
                            <option key={i.key} value={i.key}>
                              {i.name}
                              {i.vm !== null ? ` · VM ${fmtNumber(i.vm, { digits: 1 })}` : ""}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    <SubmitButton size="sm" variant={on ? "primary" : "secondary"} disabled={needsIssue && issues.length === 0}>
                      Buat draf
                    </SubmitButton>
                    {needsIssue && issues.length === 0 && <span className="text-sm text-fg-subtle">Edisi ini belum punya isu terukur.</span>}
                  </form>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </SectionPanel>
  );
}
