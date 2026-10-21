"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/cn";

/** Column header link that toggles `?<param>=<column>:<dir>` while keeping other params. */
export function SortLink({
  param,
  column,
  active,
  align,
  children,
}: {
  param: string;
  column: string;
  active: "asc" | "desc" | null;
  align?: "left" | "right" | "center";
  children: ReactNode;
}) {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  params.set(param, `${column}:${active === "desc" ? "asc" : "desc"}`);
  const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <Link
      href={`${pathname}?${params.toString()}`}
      scroll={false}
      replace
      className={cn(
        "-mx-1 inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1 py-0.5 uppercase transition-colors duration-[var(--dur-fast)] hover:text-fg",
        align === "right" && "flex-row-reverse",
        active && "text-fg",
      )}
    >
      {children}
      <Icon aria-hidden className={cn("size-3.5", !active && "opacity-50")} />
    </Link>
  );
}
