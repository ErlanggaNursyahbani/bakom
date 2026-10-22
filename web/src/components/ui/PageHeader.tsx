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
  /** A picture for the page's subject (a profile portrait): right of the text from md, centred on top below. */
  figure?: ReactNode;
  className?: string;
}

/** The page masthead: one per page, closed by a hairline rule. */
export function PageHeader({ eyebrow, title, description, meta, chips, actions, figure, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "mb-8 flex flex-col gap-5 border-b border-line pb-6 md:mb-10 md:flex-row md:justify-between md:pb-8",
        figure ? "md:items-start md:gap-10" : "md:items-end",
        className,
      )}
    >
      <div className="min-w-0 max-w-4xl">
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
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      {figure && <div className="order-first shrink-0 self-center md:order-none md:self-start">{figure}</div>}
    </header>
  );
}
