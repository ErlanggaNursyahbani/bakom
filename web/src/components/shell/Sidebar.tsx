import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "./BrandMark";
import { NavLinks } from "./NavLinks";

/**
 * Navy sidebar. ≥ 1280px: full brand block + labels + module numbers. 768–1279px: seal-only rail (labels on
 * hover/focus). < 768px: hidden — MobileNav opens the same links in a sheet.
 */
export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <aside
      aria-label="Navigasi utama"
      className="fixed inset-y-0 left-0 z-30 hidden w-[var(--rail-w)] flex-col border-r border-nav-line bg-[image:var(--nav-grad)] bg-nav px-3.5 pt-5 pb-4 text-nav-fg md:flex xl:w-[var(--sidebar-w)] xl:px-3.5"
    >
      <div className="mb-5 border-b border-nav-line pb-4">
        <Link href="/" className="flex justify-center rounded-[var(--radius-md)] focus-visible:outline-nav-accent xl:justify-start xl:px-1.5">
          <BrandMark textClassName="hidden xl:block" />
        </Link>
      </div>
      <div className="-mx-1 flex-1 px-1 xl:overflow-y-auto [scrollbar-color:var(--nav-line)_transparent]">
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
