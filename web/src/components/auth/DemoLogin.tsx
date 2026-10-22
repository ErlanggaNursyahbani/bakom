import { ShieldCheck, UserRound } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { demoLoginAction } from "@/lib/auth/demo-actions";

const ROLES = [
  { role: "admin", label: "Masuk sebagai Admin", hint: "Semua fitur + Sistem (pengguna, log, kesehatan)", Icon: ShieldCheck },
  { role: "user", label: "Masuk sebagai User", hint: "Fitur produk tanpa menu Sistem", Icon: UserRound },
] as const;

/** Local demo login (lib/auth/demo.ts): one button per role, no password or MFA. */
export function DemoLogin() {
  return (
    <form action={demoLoginAction} className="grid gap-3">
      {ROLES.map(({ role, label, hint, Icon }) => (
        <button
          key={role}
          type="submit"
          name="role"
          value={role}
          className={buttonClass(role === "admin" ? "primary" : "secondary", "md", "h-auto w-full justify-start gap-3 py-3 text-left")}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span>
            <span className="block font-semibold">{label}</span>
            <span className="block text-xs font-normal opacity-80">{hint}</span>
          </span>
        </button>
      ))}
    </form>
  );
}
