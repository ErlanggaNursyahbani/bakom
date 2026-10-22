import { Hourglass, History, Info } from "lucide-react";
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

const INTERIM_TEXT =
  "Sentimen dan sikap artikel di sini dilabel satu kali oleh Claude dari judul berita, sebagai data contoh. " +
  "% kontra dan level dihitung dari label ini. Akan diganti label Jev (TypeSafe) begitu terhubung.";

/**
 * (i) button for numbers that rest on the interim one-shot Claude labels. Click/Enter opens the note
 * (<details>, no JS); it must not sit inside a <p>.
 */
export function InterimSentimentInfo({ align = "start", className }: { align?: "start" | "end"; className?: string }) {
  return (
    <details className={cn("relative inline-block align-middle", className)}>
      <summary
        aria-label="Tentang label sentimen sementara"
        className={cn(
          "flex size-7 cursor-pointer list-none items-center justify-center rounded-full text-fg-muted [&::-webkit-details-marker]:hidden",
          "transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        )}
      >
        <Info aria-hidden className="size-4" />
      </summary>
      <span
        role="note"
        className={cn(
          "absolute top-full z-40 mt-2 block w-[min(18rem,calc(100vw-2rem))] rounded-[var(--radius-sm)] border border-line bg-surface p-3",
          "text-left text-sm leading-relaxed font-normal tracking-normal text-fg-muted shadow-2",
          align === "end" ? "right-0" : "left-0",
        )}
      >
        <span className="font-semibold text-fg">Label sementara. </span>
        {INTERIM_TEXT}
      </span>
    </details>
  );
}

/** One line per section: "Label sentimen sementara (Claude)" + (i). */
export function InterimSentimentNote({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 text-sm text-fg-muted", className)}>
      <Chip icon={<Hourglass aria-hidden />}>Label sentimen sementara</Chip>
      <span>Kontra dan level dari label satu kali oleh Claude, menunggu Jev.</span>
      <InterimSentimentInfo />
    </div>
  );
}
