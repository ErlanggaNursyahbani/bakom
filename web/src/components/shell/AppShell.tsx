import { Suspense, type ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import { can, canOpenSystemArea } from "@/lib/auth/capabilities";
import { getRunning } from "@/lib/edition";
import { listCompleteDays, listEditionDays } from "@/lib/queries/editions";
import { unreadCount } from "@/lib/queries/notifications";
import { shellSnapshot } from "@/lib/queries/shell";
import { selectedEdition } from "@/lib/range";
import type { Theme } from "@/lib/theme";
import { AlertStrip } from "./AlertStrip";
import { CommandPalette } from "./CommandPalette";
import { ShellDataProvider } from "./ShellData";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export async function AppShell({
  user,
  theme,
  search = "",
  children,
}: {
  user: SessionUser;
  theme: Theme;
  /** The request's query string (proxy `x-search`): the shell renders the status of the date in the URL. */
  search?: string;
  children: ReactNode;
}) {
  const [days, complete, running, unread] = await Promise.all([
    listEditionDays(),
    listCompleteDays(),
    getRunning(),
    unreadCount(user.id),
  ]);
  const full = new Set(complete);
  const editions = days.map((e) => ({ ...e, complete: full.has(e.date) }));
  const dates = editions.map((e) => e.date);
  const selected = selectedEdition(new URLSearchParams(search), dates);
  const initial = selected ? await shellSnapshot(selected) : null;
  const isAdmin = canOpenSystemArea(user);
  return (
    <ShellDataProvider initial={initial} dates={dates}>
      <div className="min-h-dvh md:pl-[var(--rail-w)] xl:pl-[var(--sidebar-w)]">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-brand focus:px-3 focus:py-2 focus:font-semibold focus:text-on-brand"
        >
          Lewati ke konten
        </a>
        <Sidebar isAdmin={isAdmin} />
        <Suspense>
          <TopBar
            user={{ name: user.name, email: user.email, role: user.role, isAdmin }}
            editions={editions}
            running={running}
            theme={theme}
            unread={unread}
          />
          <AlertStrip />
        </Suspense>
        <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 pt-5 pb-16 md:px-6 md:pt-6">
          {children}
        </main>
        <Suspense>
          <CommandPalette
            isAdmin={isAdmin}
            canProfile={can(user, "profiling_aktor")}
            canDraft={can(user, "buat_draf_laporan")}
            editions={editions}
          />
        </Suspense>
      </div>
    </ShellDataProvider>
  );
}
