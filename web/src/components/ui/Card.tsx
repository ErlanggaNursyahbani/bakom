import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface CardProps {
  /** Section title (h2 by default), sentence case. */
  title?: ReactNode;
  eyebrow?: ReactNode;
  /** One line under the title: scope of the data ("7 hari terakhir · semua kanal"). */
  description?: ReactNode;
  /** Mono meta, right-aligned in the header ("DATA S.D. 07.00 WIB"). */
  meta?: ReactNode;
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
  cream: "bg-surface-2 border border-gold/25",
  sunken: "bg-sunken",
};

export function Card({
  title,
  eyebrow,
  description,
  meta,
  actions,
  tone = "default",
  as: Tag = "section",
  headingLevel = 2,
  padded = true,
  className,
  children,
}: CardProps) {
  const H = headingLevel === 2 ? "h2" : "h3";
  const hasHeader = title || eyebrow || actions || meta || description;
  const titleId = useId();
  // A titled section/aside is a landmark named by its own heading (unique, unlike a generic "aside").
  return (
    <Tag aria-labelledby={title && (Tag === "section" || Tag === "aside") ? titleId : undefined} className={cn("min-w-0 rounded-[var(--radius-md)]", toneClass[tone], padded && "p-4 md:p-6", className)}>
      {hasHeader && (
        <header className={cn("mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2", !padded && "px-4 pt-4 md:px-6 md:pt-5")}>
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
            {title && (
              <H id={titleId} className="text-md font-bold text-fg">
                {title}
              </H>
            )}
            {description && <p className="mt-0.5 text-sm text-fg-subtle">{description}</p>}
          </div>
          {(meta || actions) && (
            <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
              {meta && <p className="meta">{meta}</p>}
              {actions}
            </div>
          )}
        </header>
      )}
      {children}
    </Tag>
  );
}
