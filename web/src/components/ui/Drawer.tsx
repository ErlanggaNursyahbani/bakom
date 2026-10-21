"use client";

import { useCallback, useId, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { CloseButton, useNativeDialog } from "./Dialog";

export interface DrawerProps {
  /** Default true — URL-driven drawers are rendered only when open. */
  open?: boolean;
  /** Client usage: close callback. */
  onClose?: () => void;
  /** Server usage: where closing navigates (e.g. the list URL without ?item=). */
  closeHref?: string;
  title: ReactNode;
  eyebrow?: ReactNode;
  /** Chips / actions in the header. */
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Desktop width. Mobile is always full-width (sheet). */
  size?: "md" | "lg";
}

/**
 * Right-side drawer (layer 2 detail). On < 768px it becomes a full-height sheet.
 * Server pages: render `<Drawer closeHref="/isu?d=…">` when the URL selects an item.
 */
export function Drawer({
  open = true,
  onClose,
  closeHref,
  title,
  eyebrow,
  headerExtra,
  children,
  footer,
  size = "md",
}: DrawerProps) {
  const router = useRouter();
  const close = useCallback(() => {
    if (onClose) onClose();
    else if (closeHref) router.push(closeHref, { scroll: false });
  }, [onClose, closeHref, router]);
  const ref = useNativeDialog(open, close);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(e) => e.target === e.currentTarget && close()}
      className={cn(
        "fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none border-l border-line bg-surface p-0 text-fg shadow-3",
        "backdrop:bg-overlay open:animate-[drawer-in_var(--dur-normal)_var(--ease-out)]",
        size === "md" ? "md:w-[560px]" : "md:w-[760px]",
      )}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            <h2 id={titleId} className="text-lg font-bold text-balance">
              {title}
            </h2>
            {headerExtra && <div className="mt-2 flex flex-wrap gap-2">{headerExtra}</div>}
          </div>
          <CloseButton onClick={close} />
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line bg-sunken/50 px-5 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
