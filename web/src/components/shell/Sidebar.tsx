import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "./BrandMark";
import { NavLinks } from "./NavLinks";

/**
 * Navy sidebar. ≥ 1280px: full brand block + labels. 768–1279px: seal-only rail (labels on hover/focus).
 * < 768px: hidden — MobileNav opens the same links in a sheet.
 */
export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <aside aria-label="Navigasi utama" className="fixed inset-y-0 left-0 z-30 hidden w-[var(--rail-w)] flex-col bg-nav px-3.5 pt-5 pb-4 text-nav-fg md:flex xl:w-[var(--sidebar-w)] xl:px-4">
      <Link
        href="/"
        className="mb-8 flex justify-center rounded-[var(--radius-md)] focus-visible:outline-nav-accent xl:justify-start"
      >
        <BrandMark textClassName="hidden xl:block" />
      </Link>
      <div className="-mx-1 flex-1 px-1 [scrollbar-color:var(--nav-line)_transparent] xl:overflow-y-auto">
        <Suspense>
          <NavLinks isAdmin={isAdmin} collapsible />
        </Suspense>
      </div>
      <p className="mt-4 hidden border-t border-nav-line px-3 pt-4 text-xs leading-4 text-nav-fg-muted xl:block">
        Kedeputian I · Monitoring &amp; Narasi
      </p>
    </aside>
  );
}
