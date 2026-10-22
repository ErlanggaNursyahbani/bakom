"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { slideIn, slideOut, type SlideFrom } from "@/lib/motion";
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

/** Desktop (≥ 768px) slides in from the right; mobile rises as a bottom sheet. */
function edge(): SlideFrom {
  return window.matchMedia("(min-width: 48rem)").matches ? "right" : "bottom";
}

/**
 * Give focus back to whatever opened the drawer once it is gone. URL drawers close by navigating,
 * which removes the dialog without `close()`, so the browser would leave focus on <body>. If the
 * opener was re-rendered, the link with the same href (the row's `?item=` link) takes its place.
 */
function useReturnFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  // Layout effect: runs before useNativeDialog's showModal() moves focus into the dialog.
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !active.closest("dialog")) opener.current = active;
    return () => {
      const el = opener.current;
      const href = el?.getAttribute("href");
      requestAnimationFrame(() => {
        const target = el?.isConnected ? el : href ? document.querySelector<HTMLElement>(`a[href="${CSS.escape(href)}"]`) : null;
        target?.focus({ preventScroll: true });
      });
    };
  }, [open]);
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
  useReturnFocus(open);
  const closing = useRef(false);
  const finish = useCallback(() => {
    if (onClose) onClose();
    else if (closeHref) router.push(closeHref, { scroll: false });
  }, [onClose, closeHref, router]);
  const ref = useNativeDialog(open, () => close());
  const titleId = useId();

  // Exit is animated first (faster than the entrance), then the owner closes it.
  function close() {
    const el = ref.current;
    if (!el || closing.current) return;
    closing.current = true;
    slideOut(el, edge(), () => {
      closing.current = false;
      finish();
    });
  }

  useEffect(() => {
    if (open && ref.current) slideIn(ref.current, edge());
  }, [open, ref]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(e) => e.target === e.currentTarget && close()}
      className={cn(
        "fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none bg-surface-2 p-0 text-fg shadow-3",
        "md:border-l md:border-line",
        size === "md" ? "md:w-[560px]" : "md:w-[760px]",
      )}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 pt-5 pb-4 md:px-6">
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
            <h2 id={titleId} className="font-display text-lg font-black text-balance">
              {title}
            </h2>
            {headerExtra && <div className="mt-3 flex flex-wrap items-center gap-2">{headerExtra}</div>}
          </div>
          <CloseButton onClick={close} />
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 md:px-6">{children}</div>
        {footer && (
          <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken/50 px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
