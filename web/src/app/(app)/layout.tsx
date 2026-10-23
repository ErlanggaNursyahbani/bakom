import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { requireUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

/** Every product + admin page lives under this layout: authenticated (password + MFA) users only. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // Pages enforce the temporary-password redirect themselves; the shell must still render /profil.
  const user = await requireUser({ allowTemporaryPassword: true });
  const [jar, hdrs] = await Promise.all([cookies(), headers()]);
  // Real 404 status outside the Sistem tiers on /admin/*: each admin page's requireCapability() runs inside the
  // loading.tsx stream, after a 200 has been sent. That check stays as the authoritative gate.
  const path = hdrs.get("x-pathname") ?? "";
  if (!canOpenSystemArea(user) && (path === "/admin" || path.startsWith("/admin/"))) notFound();
  return (
    <AppShell user={user} theme={parseTheme(jar.get(THEME_COOKIE)?.value)} search={hdrs.get("x-search") ?? ""}>
      {children}
    </AppShell>
  );
}
