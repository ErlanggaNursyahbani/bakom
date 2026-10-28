"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { buttonClass, Spinner } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import {
  confirmMfaSetupAction,
  loginAction,
  verifyMfaAction,
  type FormState,
} from "@/lib/auth/actions";

const inputCls =
  "h-11 w-full rounded-[var(--radius-md)] border border-line-strong bg-sunken px-3 text-base text-fg shadow-1 " +
  "transition-colors duration-[var(--dur-fast)] hover:border-accent-line focus-visible:border-accent " +
  "aria-[invalid=true]:border-negative aria-[invalid=true]:bg-negative-soft/30";

function Submit({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending || undefined} className={buttonClass("primary", "md", "mt-2 h-11 w-full")}>
      {pending && <Spinner />}
      {pending ? "Memproses…" : children}
    </button>
  );
}

function ErrorText({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2.5 text-sm font-semibold text-negative-fg"
    >
      <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
      {error}
    </p>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-display text-xs font-extrabold tracking-[0.12em] text-fg-muted uppercase">
        {label}
      </label>
      {children}
      {hint}
    </div>
  );
}

/** After a failed submit, put the cursor back where the fix happens. */
function useFocusOnError(state: FormState, target: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (state.error && target.current) {
      target.current.focus();
      target.current.select();
    }
  }, [state, target]);
}

export function LoginForm({
  next,
  initialError,
  submit = loginAction,
}: {
  next?: string;
  initialError?: string;
  /** OLR build: posts to /api/olr/login instead of the server action. */
  submit?: (prev: FormState, form: FormData) => Promise<FormState>;
}) {
  const [state, action] = useActionState(submit, { error: initialError });
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const password = useRef<HTMLInputElement>(null);
  const errorId = useId();
  useFocusOnError(state, password);
  const invalid = state.error ? true : undefined;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field id="email" label="Email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          spellCheck={false}
          required
          autoFocus={!state.email}
          defaultValue={state.email}
          aria-invalid={invalid}
          aria-describedby={state.error ? errorId : undefined}
          className={inputCls}
          placeholder="nama@bakom.go.id"
        />
      </Field>
      <Field
        id="password"
        label="Kata sandi"
        hint={
          caps && (
            <p className="text-xs font-semibold text-gold-fg" role="status">
              Caps Lock aktif
            </p>
          )
        }
      >
        <div className="relative">
          <input
            ref={password}
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            autoFocus={!!state.email}
            aria-invalid={invalid}
            aria-describedby={state.error ? errorId : undefined}
            onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
            className={cn(inputCls, "pr-12")}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            aria-pressed={show}
            className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-[var(--radius-sm)] text-fg-subtle transition-colors duration-[var(--dur-fast)] hover:text-fg focus-visible:-outline-offset-2"
          >
            {show ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
          </button>
        </div>
      </Field>
      <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-fg-muted">
        <input type="checkbox" name="remember" className="size-4 shrink-0 cursor-pointer accent-[var(--brand)]" />
        <span>
          <span className="font-semibold text-fg">Ingat saya</span> · sesi bertahan 30 hari di perangkat ini, tetap
          berakhir setelah lama tidak aktif
        </span>
      </label>
      <ErrorText id={errorId} error={state.error} />
      <Submit>Masuk</Submit>
    </form>
  );
}

function CodeField({ state }: { state: FormState }) {
  const ref = useRef<HTMLInputElement>(null);
  const errorId = useId();
  useFocusOnError(state, ref);
  return (
    <>
      <Field
        id="code"
        label="Kode 6 digit"
        hint={<p className="text-xs text-fg-subtle">Kode berganti setiap 30 detik.</p>}
      >
        <input
          ref={ref}
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? errorId : undefined}
          className={cn(inputCls, "num h-14 text-center text-2xl tracking-[0.5em] placeholder:tracking-[0.5em]")}
          placeholder="000000"
        />
      </Field>
      <ErrorText id={errorId} error={state.error} />
    </>
  );
}

export function MfaForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyMfaAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <CodeField state={state} />
      <Submit>Verifikasi</Submit>
    </form>
  );
}

export function MfaSetupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(confirmMfaSetupAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <CodeField state={state} />
      <Submit>Aktifkan MFA</Submit>
    </form>
  );
}
