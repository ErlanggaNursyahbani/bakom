"use client";

import { useActionState, useState } from "react";
import { UserPlus } from "lucide-react";
import { Button, Dialog } from "@/components/ui";
import { useAdminActions } from "./AdminActions";
import { ROLE_LABEL, type Role } from "@/lib/auth/capabilities";
import { Field, FormError, SecretReveal, SubmitButton, inputCls, useResultToast } from "./Form";

/** `roles`: the tiers the signed-in user may create (manageableRoles); the server re-checks. */
export function CreateUserDialog({ roles }: { roles: readonly Role[] }) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  return (
    <>
      <Button icon={<UserPlus aria-hidden className="size-4" />} onClick={() => setOpen(true)}>
        Tambah pengguna
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setFormKey((k) => k + 1); // fresh form (and no secret left on screen) next time
        }}
        title="Tambah pengguna"
        description="Akun baru mendapat kata sandi sementara dan wajib mendaftarkan MFA saat masuk pertama."
      >
        <CreateUserForm key={formKey} roles={roles} />
      </Dialog>
    </>
  );
}

function CreateUserForm({ roles }: { roles: readonly Role[] }) {
  const [state, action] = useActionState(useAdminActions().createUser, {});
  useResultToast(state);
  if (state.ok && state.secret) return <SecretReveal secret={state.secret} label="Kata sandi sementara" />;
  return (
    <form action={action} className="space-y-4">
      <Field label="Nama lengkap" name="name" required minLength={2} maxLength={120} autoComplete="off" />
      <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="off" placeholder="nama@bakom.go.id" />
      <div className="space-y-1.5">
        <label htmlFor="role" className="block text-sm font-semibold text-fg">
          Peran
        </label>
        <select id="role" name="role" defaultValue="viewer" className={inputCls}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <p className="text-xs text-fg-subtle">Izin tiap tier ada di matriks di bawah daftar pengguna.</p>
      </div>
      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton>Buat akun</SubmitButton>
      </div>
    </form>
  );
}
