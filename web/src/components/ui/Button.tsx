import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const base =
  "relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-display font-extrabold whitespace-nowrap select-none " +
  "transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] " +
  "active:translate-y-px disabled:opacity-50 disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:pointer-events-none " +
  "aria-busy:cursor-progress [&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-on-brand shadow-1 hover:bg-brand-hover hover:shadow-[var(--glow)] active:shadow-none",
  secondary:
    "bg-surface-2 text-fg border border-line-strong shadow-1 hover:bg-sunken hover:border-accent-line active:bg-line active:shadow-none",
  ghost: "text-fg-muted hover:bg-accent-soft hover:text-fg active:bg-line",
  danger: "bg-negative-strong text-white shadow-1 hover:bg-negative-strong-hover active:shadow-none",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm [&_svg]:size-4",
  md: "h-10 px-4 text-base [&_svg]:size-[18px]",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

/** Inline spinner for loading buttons (inherits currentColor). */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={cn("size-4 animate-[spin_700ms_linear_infinite]", className)}>
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.75" />
      <path d="M14.25 8A6.25 6.25 0 0 0 8 1.75" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon (lucide element, 16px). */
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export type ButtonProps = CommonProps &
  Omit<ComponentProps<"button">, "className" | "children"> & {
    /** Pending async action: shows a spinner in place of the icon, disables the button, sets aria-busy. */
    loading?: boolean;
  };

/** `<Button>` — a real <button>. For navigation use `<ButtonLink href>`. */
export function Button({ variant, size, icon, children, className, type = "button", loading, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export type ButtonLinkProps = CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">;

export function ButtonLink({ variant, size, icon, children, className, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
