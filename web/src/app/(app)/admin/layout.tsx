import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canOpenSystemArea } from "@/lib/auth/capabilities";

/** "Sistem" area: Super Admin and Admin (others get 404). Pages/actions still call requireCapability() themselves. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  if (!canOpenSystemArea(await requireUser())) notFound();
  return children;
}
