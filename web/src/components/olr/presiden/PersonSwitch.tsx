"use client";

// Copy of components/presiden/PersonSwitch.tsx for the OLR build: the view switches client-side (both persons are
// in the payload), so no link/navigation.
import { ArrowLeftRight } from "lucide-react";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import type { PersonWatch } from "@/lib/queries/presiden";
import { VIEWS, type View, type Who } from "@/components/presiden/model";

/**
 * Presiden / Wakil Presiden / Bandingkan selector (old COMINT "TOKOH" strip), synced to ?p=. Each person card carries
 * its window mention count so the choice already informs. `query` = the range params to keep ("" or "?d=…").
 */
export function PersonSwitch({ view, persons, onPick }: { view: View; persons: Record<Who, PersonWatch>; onPick: (v: View) => void }) {
  return (
    <nav aria-label="Pilih tokoh" className="rounded-[var(--radius-lg)] border border-line bg-panel p-2 shadow-1">
      <ul className="grid gap-2 sm:grid-cols-3">
        {VIEWS.map(({ value, label }) => {
          const active = value === view;
          const person = value === "bandingkan" ? null : persons[value];
          return (
            <li key={value} className="min-w-0">
              <button
                type="button"
                onClick={() => onPick(value)}
                aria-pressed={active}
                className={cn(
                  "flex h-full min-h-14 w-full items-center text-left gap-3 rounded-[var(--radius-md)] border px-3 py-2",
                  "transition-[background-color,border-color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active
                    ? "border-accent-line bg-accent-soft shadow-[var(--glow)]"
                    : "border-transparent hover:border-accent-line hover:bg-accent-soft",
                )}
              >
                {person ? (
                  <Avatar name={person.name} images={person} size={40} />
                ) : (
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-fg-muted ring-1 ring-line">
                    <ArrowLeftRight className="size-4" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block font-display text-base font-extrabold text-fg">{label}</span>
                  <span className="block truncate text-xs text-fg-subtle">
                    {person ? (
                      <>
                        {person.name} · <span className="num">{fmtNumber(person.mentions)}</span> berita
                      </>
                    ) : (
                      "Presiden dan Wapres berdampingan"
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
