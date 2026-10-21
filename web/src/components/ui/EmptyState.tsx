import type { ReactNode } from "react";
import { CircleAlert, Inbox } from "lucide-react";
import { cn } from "@/lib/cn";
import { NO_DATA } from "@/lib/format";

export interface EmptyStateProps {
  title?: string;
  /** Say why it's empty and what happens next ("Data masuk setiap pagi pukul 07.00 WIB."). */
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  /** "error" = loading failed: negative icon, role=alert, offer a retry action. */
  tone?: "default" | "error";
  className?: string;
}

/** Use whenever data is missing. Never fill gaps with invented numbers. */
export function EmptyState({ title = NO_DATA, description, icon, action, tone = "default", className }: EmptyStateProps) {
  const error = tone === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border border-dashed px-6 py-10 text-center md:py-12",
        error ? "border-negative/30 bg-negative-soft/40" : "border-line-strong bg-sunken/50",
        className,
      )}
    >
      <span
        className={cn(
          "mb-2 inline-flex size-11 items-center justify-center rounded-full [&_svg]:size-5",
          error ? "bg-negative-soft text-negative-fg" : "bg-surface text-fg-subtle shadow-1",
        )}
      >
        {icon ?? (error ? <CircleAlert aria-hidden /> : <Inbox aria-hidden />)}
      </span>
      <p className="text-base font-bold text-fg">{title}</p>
      {description && <p className="max-w-md text-sm text-pretty text-fg-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
