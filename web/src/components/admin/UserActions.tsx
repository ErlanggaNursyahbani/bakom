"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { KeyRound, ShieldOff, UserCheck, UserCog, UserX } from "lucide-react";
import { Button, Dialog } from "@/components/ui";
import type { ButtonVariant } from "@/components/ui/Button";
import { useAdminActions } from "./AdminActions";
import { ROLE_LABEL, type Role } from "@/lib/auth/capabilities";
import { FormError, SecretReveal, SubmitButton, inputCls, useResultToast } from "./Form";

export interface UserActionsProps {
  user: { id: string; name: string; email: string; role: Role; active: boolean; mfaEnabled: boolean };
  isSelf: boolean;
  /** Roles the signed-in user may manage (manageableRoles); the server re-checks. */
  roles: readonly Role[];
}

/** Layer-2 actions for one user. Every action confirms in a Dialog; the server re-checks all rules. */
export function UserActions({ user, isSelf, roles }: UserActionsProps) {
  const [role, setRole] = useState<Role>(user.role);
  const who = user.name || user.email;

  if (isSelf) {
    return (
      <p className="rounded-[var(--radius-md)] bg-sunken px-4 py-3 text-sm text-fg-muted">
        Ini akun Anda. Ubah kata sandi dan MFA lewat halaman Profil; peran dan status akun Anda hanya bisa diubah Super
        Admin lain.
      </p>
    );
  }

  if (!roles.includes(user.role)) {
    return (
      <p className="rounded-[var(--radius-md)] bg-sunken px-4 py-3 text-sm text-fg-muted">
        Akun {ROLE_LABEL[user.role]} hanya bisa diubah Super Admin (peran, status, kata sandi dan MFA).
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="new-role" className="block text-sm font-semibold text-fg">
          Peran
        </label>
        <div className="flex flex-wrap gap-2">
          <select
            id="new-role"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className={`${inputCls} w-auto min-w-48 flex-1`}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <ConfirmAction
            userId={user.id}
            op="role"
            role={role}
            disabled={role === user.role}
            label="Simpan peran"
            icon={<UserCog aria-hidden className="size-4" />}
            variant="secondary"
            title={`Jadikan ${who} ${ROLE_LABEL[role]}?`}
            description="Semua sesi aktifnya diakhiri; ia masuk ulang dengan hak akses baru."
            confirm="Ubah peran"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <ConfirmAction
          userId={user.id}
          op="reset_password"
          label="Atur ulang kata sandi"
          icon={<KeyRound aria-hidden className="size-4" />}
          variant="secondary"
          title={`Buat kata sandi sementara untuk ${who}?`}
          description="Kata sandi lama langsung tidak berlaku dan semua sesinya diakhiri."
          confirm="Buat kata sandi"
        />
        {user.mfaEnabled && (
          <ConfirmAction
            userId={user.id}
            op="reset_mfa"
            label="Atur ulang MFA"
            icon={<ShieldOff aria-hidden className="size-4" />}
            variant="secondary"
            title={`Atur ulang MFA ${who}?`}
            description="Untuk ponsel hilang atau ganti perangkat. Semua sesinya diakhiri dan ia wajib mendaftarkan MFA lagi saat masuk."
            confirm="Atur ulang MFA"
          />
        )}
        {user.active ? (
          <ConfirmAction
            userId={user.id}
            op="deactivate"
            label="Nonaktifkan"
            icon={<UserX aria-hidden className="size-4" />}
            variant="danger"
            title={`Nonaktifkan ${who}?`}
            description="Ia tidak bisa masuk lagi dan semua sesinya diakhiri. Riwayat dan log audit tetap tersimpan."
            confirm="Nonaktifkan"
          />
        ) : (
          <ConfirmAction
            userId={user.id}
            op="reactivate"
            label="Aktifkan kembali"
            icon={<UserCheck aria-hidden className="size-4" />}
            variant="primary"
            title={`Aktifkan kembali ${who}?`}
            description="Ia bisa masuk lagi dengan kata sandi dan MFA yang sama."
            confirm="Aktifkan"
          />
        )}
      </div>
    </div>
  );
}

interface ConfirmActionProps {
  userId: string;
  op: "role" | "deactivate" | "reactivate" | "reset_mfa" | "reset_password";
  role?: Role;
  label: string;
  icon: ReactNode;
  variant: ButtonVariant;
  title: string;
  description: string;
  confirm: string;
  disabled?: boolean;
}

function ConfirmAction({ label, icon, variant, title, description, disabled, ...form }: ConfirmActionProps) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [secretShown, setSecretShown] = useState(false);
  const close = () => {
    setOpen(false);
    setSecretShown(false);
    setRound((r) => r + 1); // next open starts from a clean form, never an old secret
  };

  return (
    <>
      <Button variant={variant} icon={icon} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={secretShown ? "Kata sandi sementara dibuat" : title}
        description={secretShown ? undefined : description}
      >
        <ConfirmForm key={round} {...form} danger={variant === "danger"} onDone={close} onSecret={() => setSecretShown(true)} />
      </Dialog>
    </>
  );
}

function ConfirmForm({
  userId,
  op,
  role,
  confirm,
  danger,
  onDone,
  onSecret,
}: Pick<ConfirmActionProps, "userId" | "op" | "role" | "confirm"> & {
  danger: boolean;
  onDone: () => void;
  onSecret: () => void;
}) {
  const [state, action] = useActionState(useAdminActions().updateUser, {});
  const ok = useResultToast(state);
  useEffect(() => {
    if (!ok) return;
    if (state.secret) onSecret();
    else onDone();
  }, [ok, state.secret, onDone, onSecret]);

  if (ok && state.secret) return <SecretReveal secret={state.secret} label="Kata sandi sementara" />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="op" value={op} />
      {role && <input type="hidden" name="role" value={role} />}
      <FormError state={state} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Batal
        </Button>
        <SubmitButton variant={danger ? "danger" : "primary"}>{confirm}</SubmitButton>
      </div>
    </form>
  );
}
