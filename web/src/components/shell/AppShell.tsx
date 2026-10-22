import { Suspense, type ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import { getRunning, type EditionSummary } from "@/lib/edition";
import { listEditionDays } from "@/lib/queries/editions";
import { unreadCount } from "@/lib/queries/notifications";
import type { Theme } from "@/lib/theme";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export async function AppShell({
  user,
  theme,
  children,
}: {
  user: SessionUser;
  /** Unused: the picker loads its own list with each edition's kind. Kept until the callers stop passing it. */
  editions?: EditionSummary[];
  theme: Theme;
  children: ReactNode;
}) {
  const [editions, running, unread] = await Promise.all([listEditionDays(), getRunning(), unreadCount(user.id)]);
  const isAdmin = user.role === "admin";
  return (
    <div className="min-h-dvh md:pl-[var(--rail-w)] xl:pl-[var(--sidebar-w)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-brand focus:px-3 focus:py-2 focus:font-semibold focus:text-on-brand"
      >
        Lewati ke konten
      </a>
      <Sidebar isAdmin={isAdmin} />
      <Suspense>
        <TopBar user={{ name: user.name, email: user.email, role: user.role }} editions={editions} running={running} theme={theme} unread={unread} />
      </Suspense>
      <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 pt-6 pb-16 md:px-8 md:pt-10">
        {children}
      </main>
      <CommandPalette isAdmin={isAdmin} />
    </div>
  );
}
