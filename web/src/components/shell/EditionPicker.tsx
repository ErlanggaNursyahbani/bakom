"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { fmtDate } from "@/lib/format";

export interface EditionOption {
  date: string;
}

/** Selected edition lives in the URL as ?d=YYYY-MM-DD. Empty value = latest edition. */
export function EditionPicker({ editions }: { editions: EditionOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const current = search.get("d") ?? "";

  if (editions.length === 0) {
    return <span className="text-sm text-fg-subtle">Belum ada edisi</span>;
  }

  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Pilih edisi</span>
      <CalendarDays aria-hidden className="pointer-events-none absolute left-2.5 size-4 text-fg-subtle" />
      <select
        value={current}
        onChange={(e) => {
          const p = new URLSearchParams(search.toString());
          if (e.target.value) p.set("d", e.target.value);
          else p.delete("d");
          const qs = p.toString();
          router.push(qs ? `${pathname}?${qs}` : pathname);
        }}
        className="h-10 appearance-none rounded-[var(--radius-md)] border border-line-strong bg-surface pr-3 pl-8 text-sm font-semibold text-fg hover:bg-sunken"
      >
        <option value="">Edisi terbaru · {fmtDate(editions[0].date)}</option>
        {editions.map((e) => (
          <option key={e.date} value={e.date}>
            {fmtDate(e.date, "EEEE, d MMM yyyy")}
          </option>
        ))}
      </select>
    </label>
  );
}
