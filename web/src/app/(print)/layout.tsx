import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";

/** Print views (A4, no app shell). Owner: reports. */
export default async function PrintLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <div className="min-h-dvh bg-white text-black">{children}</div>;
}
