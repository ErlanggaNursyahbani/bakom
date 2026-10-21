"use client";

import { Suspense, useState } from "react";
import { Menu } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import type { Theme } from "@/lib/theme";
import { BrandMark } from "./BrandMark";
import { EditionPicker, type EditionOption } from "./EditionPicker";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";

export function MobileNav({ isAdmin, editions, theme }: { isAdmin: boolean; editions: EditionOption[]; theme: Theme }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buka menu"
        className="inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted hover:bg-sunken hover:text-fg lg:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={<BrandMark />} className="max-w-sm">
        <Suspense>
          <div className="mb-5 flex items-center gap-2 sm:hidden">
            <EditionPicker editions={editions} />
            <ThemeToggle initial={theme} />
          </div>
          <NavLinks isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
        </Suspense>
      </Dialog>
    </>
  );
}
