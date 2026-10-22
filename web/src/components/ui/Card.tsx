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
  /** default = panel; cream = highlighted panel (teal tint + glow: takeaways, suggestions); sunken = well. */
  tone?: "default" | "cream" | "sunken";
  as?: "section" | "div" | "article" | "aside";
  headingLevel?: 2 | 3;
  padded?: boolean;
  className?: string;
  children?: ReactNode;
}

const toneClass = {
  default: "bg-panel border border-line shadow-1",
  cream: "bg-surface-2 bg-[linear-gradient(160deg,var(--accent-soft),transparent_60%)] border border-accent-line shadow-[var(--glow)]",
  sunken: "bg-sunken border border-line",
};

/**
 * Section panel (old COMINT `.c`): title row (eyebrow · title · description) with meta/actions on the right.
 * Also exported as `SectionPanel`.
 */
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
    <Tag aria-labelledby={title && (Tag === "section" || Tag === "aside") ? titleId : undefined} className={cn("min-w-0 rounded-[var(--radius-lg)]", toneClass[tone], padded && "p-4 md:p-5", className)}>
      {hasHeader && (
        <header className={cn("mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2", !padded && "px-4 pt-4 md:px-6 md:pt-5")}>
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
            {title && (
              <H id={titleId} className="font-display text-md font-black text-fg">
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

/** The module-page name for a titled panel. Same component as Card. */
export const SectionPanel = Card;
