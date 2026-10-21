import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "./BrandMark";
import { NavLinks } from "./NavLinks";

/** Fixed desktop sidebar (≥ 1024px). Below that, MobileNav opens the same links in a sheet. */
export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
      <Link href="/" className="mb-8 px-2" aria-label="Bakom COMINT — Hari Ini">
        <BrandMark />
      </Link>
      <Suspense>
        <NavLinks isAdmin={isAdmin} />
      </Suspense>
      <p className="mt-auto px-3 text-xs text-fg-subtle">Kedeputian I · Monitoring &amp; Narasi</p>
    </aside>
  );
}
