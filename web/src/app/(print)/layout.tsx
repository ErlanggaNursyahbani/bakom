import type { ReactNode } from "react";

/**
 * Print views (A4, no app shell). Owner: reports. No auth here on purpose: the print page itself
 * accepts either a signed-in user or the PDF renderer's short-lived print token (see its docstring).
 */
export default function PrintLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-white text-black">{children}</div>;
}
