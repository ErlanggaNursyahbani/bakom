import type { ReactNode } from "react";
import { OlrAppShell } from "@/components/olr/OlrAppShell";

/** OLR build: the client AppShell; auth is checked by /api/olr/shell and each page's own call (401 → /login). */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <OlrAppShell>{children}</OlrAppShell>;
}
