import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface CardProps {
  /** Section title (h2 by default). */
  title?: ReactNode;
  eyebrow?: ReactNode;
  /** Right-aligned header slot (buttons, legend, link). */
  actions?: ReactNode;
  /** default = white surface; cream = brand panel (takeaways, suggestions); sunken = well. */
  tone?: "default" | "cream" | "sunken";
  as?: "section" | "div" | "article" | "aside";
  headingLevel?: 2 | 3;
  padded?: boolean;
  className?: string;
  children?: ReactNode;
}

const toneClass = {
  default: "bg-surface border border-line shadow-1",
  cream: "bg-surface-2 border border-line",
  sunken: "bg-sunken",
};

export function Card({
  title,
  eyebrow,
  actions,
  tone = "default",
  as: Tag = "section",
  headingLevel = 2,
  padded = true,
  className,
  children,
}: CardProps) {
  const H = headingLevel === 2 ? "h2" : "h3";
  const hasHeader = title || eyebrow || actions;
  return (
    <Tag className={cn("rounded-[var(--radius-md)]", toneClass[tone], padded && "p-4 md:p-5", className)}>
      {hasHeader && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            {title && <H className="text-md font-bold text-fg">{title}</H>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}
