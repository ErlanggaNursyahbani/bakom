import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/AppShell";
import { requireUser } from "@/lib/auth";
import { listEditions } from "@/lib/edition";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

/** Every product + admin page lives under this layout: authenticated (password + MFA) users only. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [editions, jar] = await Promise.all([listEditions(), cookies()]);
  return (
    <AppShell user={user} editions={editions} theme={parseTheme(jar.get(THEME_COOKIE)?.value)}>
      {children}
    </AppShell>
  );
}
