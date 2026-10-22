import { Suspense, type ReactNode } from "react";
import { LEVEL_SEVERITY, highestLevel, issueHref } from "@/components/issues/model";
import type { SessionUser } from "@/lib/auth";
import { getRunning, listEditions, type EditionSummary } from "@/lib/edition";
import { listEditionDays } from "@/lib/queries/editions";
import { listIssueSnapshots } from "@/lib/queries/issues";
import { unreadCount } from "@/lib/queries/notifications";
import type { Theme } from "@/lib/theme";
import { AlertStrip, type AlertItem } from "./AlertStrip";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { TopBar, type ShellStatus } from "./TopBar";

/** Top-bar status + LIVE ALERT items, from the latest edition (the shell never sees the page's ?d=). */
async function latestStatus(): Promise<{ status: ShellStatus | null; alerts: AlertItem[] }> {
  const latest = (await listEditions())[0];
  if (!latest) return { status: null, alerts: [] };
  const issues = await listIssueSnapshots(latest.date);
  const alerts = issues
    .filter((r) => r.level === "siaga" || r.level === "krisis")
    .sort((a, b) => LEVEL_SEVERITY[b.level!] - LEVEL_SEVERITY[a.level!] || (b.vm ?? -1) - (a.vm ?? -1))
    .map((r) => ({ key: r.key, label: r.label, vm: r.vm, delta: r.delta, level: r.level!, href: issueHref(r.key, null) }));
  // Printed status wins; otherwise the most severe stored issue level (derived, never invented).
  const status = { date: latest.date, asOf: latest.asOf?.toISOString() ?? null, level: latest.statusLevel ?? highestLevel(issues) };
  return { status, alerts };
}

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
  const [editions, running, unread, { status, alerts }] = await Promise.all([
    listEditionDays(),
    getRunning(),
    unreadCount(user.id),
    latestStatus(),
  ]);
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
        <TopBar
          user={{ name: user.name, email: user.email, role: user.role }}
          editions={editions}
          running={running}
          theme={theme}
          unread={unread}
          status={status}
        />
      </Suspense>
      {alerts.length > 0 && <AlertStrip items={alerts} />}
      <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 pt-5 pb-16 md:px-6 md:pt-6">
        {children}
      </main>
      <CommandPalette isAdmin={isAdmin} />
    </div>
  );
}
