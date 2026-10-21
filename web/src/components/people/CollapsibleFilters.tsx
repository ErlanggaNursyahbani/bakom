"use client";

import { useId, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Below 768px the filter form folds behind one "Filter (n)" button so results show on the first screen. */
export function CollapsibleFilters({ active, children }: { active: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn(buttonClass("secondary", "md"), "w-full justify-center md:hidden")}
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        Filter{active > 0 && <span className="num">({active} aktif)</span>}
      </button>
      <div id={id} className={cn(open ? "mt-3 block" : "hidden", "md:mt-0 md:block")}>
        {children}
      </div>
    </div>
  );
}
