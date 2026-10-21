import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/cn";
import { NO_DATA } from "@/lib/format";

export interface EmptyStateProps {
  title?: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Use whenever data is missing. Never fill gaps with invented numbers. */
export function EmptyState({ title = NO_DATA, description, icon, action, className }: EmptyStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] bg-sunken px-6 py-10 text-center",
        className,
      )}
    >
      <span className="text-fg-subtle">{icon ?? <Inbox aria-hidden className="size-6" />}</span>
      <p className="text-base font-bold text-fg">{title}</p>
      {description && <p className="max-w-md text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
