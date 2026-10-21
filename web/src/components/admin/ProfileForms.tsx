"use client";

import { useActionState, useState } from "react";
import { LogOut } from "lucide-react";
import { Button, Dialog } from "@/components/ui";
import {
  changePasswordAction,
  logoutAllAction,
  restartMfaAction,
  revokeSessionAction,
} from "@/lib/admin/profile-actions";
import { Field, FormError, SubmitButton, useResultToast } from "./Form";

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePasswordAction, {});
  useResultToast(state);
  return (
    // key: clear the fields after a successful change
    <form key={state.ok ? state.at : "form"} action={action} className="space-y-4">
      <Field label="Kata sandi saat ini" name="current" type="password" autoComplete="current-password" required />
      <Field
        label="Kata sandi baru"
        name="next"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        hint="Minimal 12 karakter. Frasa panjang yang mudah diingat lebih baik daripada kombinasi simbol; kata sandi yang umum ditolak."
      />
      <Field label="Ulangi kata sandi baru" name="confirm" type="password" autoComplete="new-password" required />
      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton>Ganti kata sandi</SubmitButton>
      </div>
    </form>
  );
}

export function RestartMfaForm() {
  const [state, action] = useActionState(restartMfaAction, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kata sandi" name="password" type="password" autoComplete="current-password" required />
        <Field
          label="Kode MFA saat ini"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          placeholder="000000"
        />
      </div>
      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="secondary">Daftarkan ulang MFA</SubmitButton>
      </div>
    </form>
  );
}

export function RevokeSessionButton({ sessionRef, label }: { sessionRef: string; label: string }) {
  const [state, action] = useActionState(revokeSessionAction, {});
  useResultToast(state);
  return (
    <form action={action} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="ref" value={sessionRef} />
      <SubmitButton variant="ghost" className="h-9 px-3 text-sm">
        <span>
          Akhiri<span className="sr-only"> sesi {label}</span>
        </span>
      </SubmitButton>
      {state.error && (
        <span role="alert" className="text-xs font-semibold text-negative-fg">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function LogoutAllButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" icon={<LogOut aria-hidden className="size-4" />} onClick={() => setOpen(true)}>
        Keluar dari semua perangkat
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Keluar dari semua perangkat?"
        description="Semua sesi diakhiri, termasuk yang ini. Anda perlu masuk ulang dengan kata sandi dan kode MFA."
        footer={
          <form action={logoutAllAction} className="flex gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <SubmitButton variant="danger">Keluar semua</SubmitButton>
          </form>
        }
      />
    </>
  );
}
