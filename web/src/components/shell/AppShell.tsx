import { Suspense, type ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import type { EditionSummary } from "@/lib/edition";
import type { Theme } from "@/lib/theme";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({
  user,
  editions,
  theme,
  children,
}: {
  user: SessionUser;
  editions: EditionSummary[];
  theme: Theme;
  children: ReactNode;
}) {
  const isAdmin = user.role === "admin";
  return (
    <div className="min-h-dvh lg:pl-[var(--sidebar-w)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
      >
        Lewati ke konten
      </a>
      <Sidebar isAdmin={isAdmin} />
      <Suspense>
        <TopBar
          user={{ name: user.name, email: user.email, role: user.role }}
          editions={editions.map((e) => ({ date: e.date }))}
          theme={theme}
        />
      </Suspense>
      <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
      <CommandPalette isAdmin={isAdmin} />
    </div>
  );
}
