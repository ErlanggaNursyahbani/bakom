import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";

/** "Sistem" area: admins only (non-admins get 404). Pages/actions must still call requireAdmin() themselves. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return children;
}
