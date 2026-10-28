"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { CircleCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import type { StepUpState } from "@/lib/reports/brief-ops";
import { useReportActions } from "./ReportActions";

/** Re-enter the authenticator code; on success the download starts and the user can go back. */
export function StepUpForm({ next, backHref }: { next: string; backHref: string }) {
  const { stepUp } = useReportActions();
  const [state, action, pending] = useActionState<StepUpState, FormData>(stepUp, {});

  useEffect(() => {
    if (state.next) window.location.assign(state.next);
  }, [state.next]);

  if (state.next) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-[var(--radius-md)] bg-positive-soft p-4 text-positive-fg">
        <p className="flex items-center gap-2 font-bold">
          <CircleCheck aria-hidden className="size-5" /> Terverifikasi. Unduhan dimulai.
        </p>
        <p className="text-sm">
          Jika unduhan tidak mulai,{" "}
          <a href={state.next} className="font-bold underline underline-offset-2">
            klik di sini
          </a>
          .
        </p>
        <Link href={backHref} className="text-sm font-bold underline underline-offset-2">
          Kembali ke laporan
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1">
        <label htmlFor="code" className="text-sm font-semibold text-fg-muted">
          Kode 6 digit dari aplikasi autentikator
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          aria-invalid={!!state.error}
          aria-describedby={state.error ? "code-error" : undefined}
          className="num h-12 w-48 rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-xl tracking-[0.3em] text-fg"
        />
        {state.error && (
          <p id="code-error" role="alert" className="text-sm font-semibold text-negative-fg">
            {state.error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={pending} icon={<ShieldCheck aria-hidden className="size-4" />}>
          Verifikasi &amp; unduh
        </Button>
        <Link href={backHref} className="inline-flex h-10 items-center px-3 text-sm font-semibold text-fg-muted hover:text-fg">
          Batal
        </Link>
      </div>
    </form>
  );
}
