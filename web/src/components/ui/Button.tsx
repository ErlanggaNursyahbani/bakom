import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-semibold whitespace-nowrap " +
  "transition-[background-color,color,border-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] " +
  "active:translate-y-px disabled:opacity-50 disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:pointer-events-none";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover shadow-1",
  secondary: "bg-surface text-fg border border-line-strong hover:bg-sunken",
  ghost: "text-fg-muted hover:bg-sunken hover:text-fg",
  danger: "bg-negative text-white hover:opacity-90 shadow-1",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-10 px-4 text-base",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon (lucide element, 16px). */
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export type ButtonProps = CommonProps & Omit<ComponentProps<"button">, "className" | "children">;

/** `<Button>` — a real <button>. For navigation use `<ButtonLink href>`. */
export function Button({ variant, size, icon, children, className, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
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
