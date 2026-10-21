"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Check, CircleAlert, Copy } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import type { ButtonVariant } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { ActionState } from "@/lib/admin/form-state";

export const inputCls =
  "h-10 w-full rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-base text-fg " +
  "placeholder:text-fg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:cursor-not-allowed disabled:opacity-50";

export function Field({
  label,
  hint,
  className,
  ...input
}: { label: string; hint?: ReactNode } & ComponentProps<"input">) {
  const id = input.id ?? input.name;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-fg">
        {label}
      </label>
      <input id={id} className={inputCls} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-fg-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  className,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending} aria-busy={pending} className={className}>
      {pending ? "Memproses…" : children}
    </Button>
  );
}

export function FormError({ state }: { state: ActionState }) {
  if (!state.error) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2 text-sm font-semibold text-negative-fg"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {state.error}
    </p>
  );
}

/** Toast every successful result once (keyed by state.at). Returns true while the last result was a success. */
export function useResultToast(state: ActionState): boolean {
  const { toast } = useToast();
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.at && state.at !== seen.current && state.ok && state.message) toast(state.message, "success");
    seen.current = state.at;
  }, [state, toast]);
  return !!state.ok;
}

/** One-time secret (temporary password): shown once, copyable, never stored client-side. */
export function SecretReveal({ secret, label }: { secret: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-[var(--radius-md)] bg-surface-2 p-4">
      <p className="text-sm font-semibold text-fg">{label}</p>
      <div className="flex items-center gap-2">
        <code className="num min-w-0 flex-1 rounded-[var(--radius-sm)] bg-surface px-3 py-2 text-base break-all text-fg select-all">
          {secret}
        </code>
        <Button
          variant="secondary"
          size="sm"
          icon={copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
          onClick={() => {
            navigator.clipboard?.writeText(secret).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? "Tersalin" : "Salin"}
        </Button>
      </div>
      <p className="text-xs text-fg-muted">
        Sampaikan lewat jalur aman. Kata sandi ini tidak akan ditampilkan lagi; pengguna wajib menggantinya di Profil dan
        mendaftarkan MFA saat masuk pertama.
      </p>
    </div>
  );
}
