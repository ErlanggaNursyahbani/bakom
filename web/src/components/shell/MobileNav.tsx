"use client";

import { Suspense, useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { useNativeDialog } from "@/components/ui/Dialog";
import { slideIn } from "@/lib/motion";
import type { Theme } from "@/lib/theme";
import { BrandMark } from "./BrandMark";
import type { Running } from "@/lib/running";
import { EditionPicker, type EditionOption } from "./EditionPicker";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";

/** < 768px: hamburger opens the navy navigation as a left sheet (never a stacked sidebar). */
export function MobileNav({
  isAdmin,
  editions,
  running,
  theme,
}: {
  isAdmin: boolean;
  editions: EditionOption[];
  running: Running | null;
  theme: Theme;
}) {
  const [open, setOpen] = useState(false);
  const ref = useNativeDialog(open, () => setOpen(false));

  useEffect(() => {
    if (open && ref.current) slideIn(ref.current, "left");
  }, [open, ref]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buka menu"
        aria-expanded={open}
        className="-ml-2 inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line md:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </button>
      <dialog
        ref={ref}
        aria-label="Menu utama"
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(320px,calc(100vw-48px))] max-w-none bg-nav bg-[image:var(--nav-grad)] p-0 text-nav-fg shadow-3"
      >
        <div className="flex h-full flex-col px-4 pt-5 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="mb-6 flex items-start justify-between gap-2">
            <BrandMark />
            <div className="-mt-1 -mr-1 flex shrink-0 items-center">
              <span className="sm:hidden">
                <ThemeToggle
                  initial={theme}
                  className="text-nav-fg-muted hover:bg-nav-hover hover:text-nav-fg focus-visible:outline-nav-accent"
                />
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup menu"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-nav-fg-muted hover:bg-nav-hover hover:text-nav-fg focus-visible:outline-nav-accent"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
          </div>
          <div className="-mx-1 flex-1 overflow-y-auto overscroll-contain px-1">
            <Suspense>
              <NavLinks isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
            </Suspense>
          </div>
          <div className="mt-4 border-t border-nav-line pt-4 sm:hidden">
            <Suspense>
              <EditionPicker editions={editions} running={running} onNavigate={() => setOpen(false)} className="w-full" />
            </Suspense>
          </div>
        </div>
      </dialog>
    </>
  );
}
