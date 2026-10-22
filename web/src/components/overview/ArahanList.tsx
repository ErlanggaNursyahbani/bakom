import Link from "next/link";
import { Clock, Users } from "lucide-react";
import { Chip, EmptyState, FallbackNote } from "@/components/ui";
import { cn } from "@/lib/cn";
import { issueHref } from "@/components/issues/model";
import type { Arahan } from "@/lib/queries/overview";
import { fmtActors } from "./model";

/** Cream suggestion box: the Daily Brief's P1 directives (action, timing, actors). */
export function ArahanList({
  items,
  date,
  from,
  className,
}: {
  items: Arahan[];
  date: string;
  /** Edition the items come from, when it is older than `date`. */
  from: string | null;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="arahan-p1"
      className={cn("rounded-[var(--radius-lg)] border border-line bg-surface-2 p-4 md:p-6", className)}
    >
      <header className="mb-4">
        <h2 id="arahan-p1" className="text-md font-bold text-fg">
          Arahan P1
        </h2>
        <p className="mt-1 text-sm text-fg-muted">Langkah komunikasi prioritas dari Daily Brief.</p>
        <FallbackNote from={from} date={date} className="mt-3" />
      </header>
      {items.length === 0 ? (
        <EmptyState className="bg-surface/60" description="Belum ada Daily Brief yang memuat arahan P1." />
      ) : (
        <ol className="divide-y divide-line">
          {items.map((a) => {
            const actors = fmtActors(a.actors);
            return (
              <li key={a.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="brand">{a.priority}</Chip>
                  {a.issueKey && a.issueLabel && (
                    <Link
                      href={issueHref(a.issueKey, date)}
                      className="text-sm font-semibold text-fg-muted underline decoration-line-strong hover:text-fg"
                    >
                      {a.issueLabel}
                    </Link>
                  )}
                </div>
                <p className="mt-2 text-base text-fg">{a.action}</p>
                {(a.timing || actors) && (
                  <dl className="mt-2 space-y-1 text-sm text-fg-muted">
                    {a.timing && (
                      <div className="flex items-start gap-1.5">
                        <dt>
                          <Clock aria-hidden className="mt-0.5 size-4 text-fg-subtle" />
                          <span className="sr-only">Waktu</span>
                        </dt>
                        <dd>{a.timing}</dd>
                      </div>
                    )}
                    {actors && (
                      <div className="flex items-start gap-1.5">
                        <dt>
                          <Users aria-hidden className="mt-0.5 size-4 text-fg-subtle" />
                          <span className="sr-only">Pelaksana</span>
                        </dt>
                        <dd>{actors}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
