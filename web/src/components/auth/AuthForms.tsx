"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import {
  confirmMfaSetupAction,
  loginAction,
  verifyMfaAction,
  type FormState,
} from "@/lib/auth/actions";

const inputCls =
  "h-11 w-full rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-base text-fg " +
  "focus-visible:outline-2 focus-visible:outline-ring";

function Submit({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-11 w-full")}>
      {pending ? "Memproses…" : children}
    </button>
  );
}

function ErrorText({ state }: { state: FormState }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2 text-sm font-semibold text-negative-fg">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {state.error}
    </p>
  );
}

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, action] = useActionState(loginAction, { error: initialError });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-semibold text-fg">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.email}
          className={inputCls}
          placeholder="nama@bakom.go.id"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-semibold text-fg">
          Kata sandi
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={inputCls} />
      </div>
      <ErrorText state={state} />
      <Submit>Masuk</Submit>
    </form>
  );
}

function CodeField() {
  return (
    <div className="space-y-1.5">
      <label htmlFor="code" className="block text-sm font-semibold text-fg">
        Kode 6 digit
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
        className={`${inputCls} num text-center text-xl tracking-[0.4em]`}
        placeholder="000000"
      />
    </div>
  );
}

export function MfaForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyMfaAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <CodeField />
      <ErrorText state={state} />
      <Submit>Verifikasi</Submit>
    </form>
  );
}

export function MfaSetupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(confirmMfaSetupAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <CodeField />
      <ErrorText state={state} />
      <Submit>Aktifkan MFA</Submit>
    </form>
  );
}
