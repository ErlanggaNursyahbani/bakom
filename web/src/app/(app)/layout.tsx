import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { requireUser } from "@/lib/auth";
import { listEditions } from "@/lib/edition";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

/** Every product + admin page lives under this layout: authenticated (password + MFA) users only. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // Pages enforce the temporary-password redirect themselves; the shell must still render /profil.
  const user = await requireUser({ allowTemporaryPassword: true });
  const [editions, jar, hdrs] = await Promise.all([listEditions(), cookies(), headers()]);
  // Real 404 status for non-admins on /admin/*: admin/layout's requireAdmin() runs inside the
  // loading.tsx stream, after a 200 has been sent. That check stays as the authoritative gate.
  const path = hdrs.get("x-pathname") ?? "";
  if (user.role !== "admin" && (path === "/admin" || path.startsWith("/admin/"))) notFound();
  return (
    <AppShell user={user} editions={editions} theme={parseTheme(jar.get(THEME_COOKIE)?.value)}>
      {children}
    </AppShell>
  );
}
