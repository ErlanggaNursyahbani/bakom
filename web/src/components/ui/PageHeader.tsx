import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface PageHeaderProps {
  /** The question this screen answers, or context ("Brief pagi · 20 Okt 2026"). */
  eyebrow?: ReactNode;
  /** The takeaway sentence — a conclusion, not a label. Rendered as the page h1. */
  title: ReactNode;
  /** One short supporting line under the title. */
  description?: ReactNode;
  /** Status chips shown next to the eyebrow. */
  chips?: ReactNode;
  /** Right-aligned actions (buttons). */
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, title, description, chips, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0 max-w-4xl">
        {(eyebrow || chips) && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            {chips}
          </div>
        )}
        <h1 className="text-xl font-bold text-balance text-fg md:text-2xl">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-base text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
