import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom";
  className?: string;
}

/**
 * CSS-only tooltip, server-renderable. Hover waits 400ms (no flicker while scanning);
 * keyboard focus shows it instantly. The trigger (children) must be focusable if the tip carries information.
 */
export function Tooltip({ content, children, side = "top", className }: TooltipProps) {
  const id = useId();
  return (
    <span className={cn("group/tt relative inline-flex", className)} aria-describedby={id}>
      {children}
      <span
        role="tooltip"
        id={id}
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 w-max max-w-64 -translate-x-1/2 rounded-[var(--radius-sm)] bg-fg px-2.5 py-1.5",
          "text-xs font-semibold text-bg opacity-0 shadow-2",
          "transition-[opacity,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
          "group-hover/tt:opacity-100 group-hover/tt:delay-[400ms] group-focus-within/tt:opacity-100 group-focus-within/tt:delay-0",
          side === "top"
            ? "bottom-full mb-2 translate-y-1 group-hover/tt:translate-y-0 group-focus-within/tt:translate-y-0"
            : "top-full mt-2 -translate-y-1 group-hover/tt:translate-y-0 group-focus-within/tt:translate-y-0",
        )}
      >
        {content}
      </span>
    </span>
  );
}
