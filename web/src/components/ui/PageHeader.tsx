import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface PageHeaderProps {
  /** The question this screen answers, or context ("Brief pagi · 20 Okt 2026"). */
  eyebrow?: ReactNode;
  /** The takeaway sentence — a conclusion, not a label. Rendered as the page h1.
   *  Emphasise at most one phrase with <span className="hl-negative|hl-positive|hl-gold">. */
  title: ReactNode;
  /** One short supporting line under the title. */
  description?: ReactNode;
  /** Mono dateline / provenance under the title ("Data s.d. 07.00 WIB · 1.284 artikel"). */
  meta?: ReactNode;
  /** Status chips shown next to the eyebrow. */
  chips?: ReactNode;
  /** Right-aligned actions (buttons). */
  actions?: ReactNode;
  /** Shown left of the text, beside the title (e.g. a profile portrait). */
  leading?: ReactNode;
  className?: string;
}

/** The page masthead: one per page, closed by a hairline rule. */
export function PageHeader({ eyebrow, title, description, meta, chips, actions, leading, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "mb-8 flex flex-col gap-5 border-b border-line pb-6 md:mb-10 md:flex-row md:items-end md:justify-between md:pb-8",
        className,
      )}
    >
      <div className="flex min-w-0 max-w-4xl flex-col gap-4 sm:flex-row sm:items-start md:gap-5">
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0">
          {(eyebrow || chips) && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              {eyebrow && <p className="eyebrow">{eyebrow}</p>}
              {chips}
            </div>
          )}
          <h1 className="takeaway">{title}</h1>
          {description && <p className="mt-3 max-w-[68ch] text-base text-fg-muted">{description}</p>}
          {meta && <p className="meta mt-3">{meta}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
