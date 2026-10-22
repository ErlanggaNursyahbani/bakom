import type { ReactNode } from "react";
import { Unplug } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * "Sumber belum terhubung": stands in for a section of the old COMINT that has no data source in our system yet
 * (survei persepsi, geo per provinsi, SNA, video pendek...). Never replace it with sample numbers.
 */
export function SourcePending({ what, note, className }: { what?: string; note?: ReactNode; className?: string }) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-3 rounded-[var(--radius-lg)] border border-dashed border-line-strong bg-sunken/60 px-4 py-3",
        className,
      )}
    >
      <Unplug aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
      <p className="min-w-0 text-sm text-fg-muted">
        <span className="font-display font-extrabold text-fg">Sumber belum terhubung</span>
        {what && <span> · {what}</span>}
        <span className="block text-fg-subtle">{note ?? "Bagian ini tampil setelah sumber datanya masuk ke sistem."}</span>
      </p>
    </div>
  );
}
