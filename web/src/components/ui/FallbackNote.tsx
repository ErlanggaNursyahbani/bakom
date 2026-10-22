import { Hourglass, History } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { Chip } from "./Chip";

/**
 * Provenance of a curated section shown from an older edition than the selected one
 * ("Data per 20 Okt 2026 · edisi terakhir yang memuat bagian ini"). Renders nothing when they are the same.
 */
export function FallbackNote({ from, date, className }: { from: string | null; date: string; className?: string }) {
  if (!from || from === date) return null;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <Chip icon={<History aria-hidden />}>Data per {fmtDate(from)}</Chip>
      <span className="meta">edisi terakhir yang memuat bagian ini</span>
    </p>
  );
}

/** Shown once per section while article sentiment labels (Jev) are not in yet. */
export function PendingSentiment({ children = "Menunggu label sentimen", className }: { children?: string; className?: string }) {
  return (
    <Chip icon={<Hourglass aria-hidden />} className={className}>
      {children}
    </Chip>
  );
}
