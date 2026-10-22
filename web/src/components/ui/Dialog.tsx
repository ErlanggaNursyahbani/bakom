"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface ModalBaseProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Native <dialog> (focus trap, Esc, inert background) shared by Dialog and Drawer. */
export function useNativeDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    el.addEventListener("cancel", handleCancel);
    return () => el.removeEventListener("cancel", handleCancel);
  }, [onClose]);
  return ref;
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Tutup"
      className="-mt-1 -mr-2 inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line"
    >
      <X aria-hidden className="size-5" />
    </button>
  );
}

export type DialogProps = ModalBaseProps;

/** Centered modal for confirmations and short forms. */
export function Dialog({ open, onClose, title, description, children, footer, className }: DialogProps) {
  const ref = useNativeDialog(open, onClose);
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "m-auto w-[calc(100%-32px)] max-w-lg rounded-[var(--radius-lg)] border border-line-strong bg-surface-2 p-0 text-fg shadow-3",
        "open:animate-[rise-in_var(--dur-normal)_var(--ease-out)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 md:px-6 md:pt-6">
        <div>
          <h2 id={titleId} className="font-display text-lg font-black">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-fg-muted text-pretty">{description}</p>}
        </div>
        <CloseButton onClick={onClose} />
      </div>
      {children && <div className="px-5 pb-5 md:px-6 md:pb-6">{children}</div>}
      {footer && (
        <div className="flex flex-wrap justify-end gap-2 rounded-b-[var(--radius-lg)] border-t border-line bg-sunken/50 px-5 py-3 md:px-6">
          {footer}
        </div>
      )}
    </dialog>
  );
}
