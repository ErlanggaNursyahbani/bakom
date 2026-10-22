import { History } from "lucide-react";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import type { DateSpan } from "@/lib/queries/range";

/**
 * Range-mode provenance of a curated section (client PDFs): which edition it comes from, and whether the
 * curated data stops before the end of the selected range ("Data kurasi s.d. 20 Okt 2026"). Used by
 * Tokoh, Media and Program. Renders nothing without an edition.
 */
export function CuratedNote({ from, span, className }: { from: string | null; span: DateSpan; className?: string }) {
  if (!from) return null;
  const stops = from < span.to;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <Chip icon={<History aria-hidden />}>
        {stops ? `Data kurasi s.d. ${fmtDate(from)}` : `Data kurasi edisi ${fmtDate(from)}`}
      </Chip>
      <span className="meta">
        {from < span.from ? "tidak ada edisi kurasi dalam rentang ini" : "edisi kurasi terakhir dalam rentang"}
      </span>
    </p>
  );
}
