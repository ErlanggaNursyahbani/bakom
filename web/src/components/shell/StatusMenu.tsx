"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateTime, NO_DATA } from "@/lib/format";
import { runningNote, type Running } from "@/lib/running";
import { LEVEL_CODE, LEVEL_LABEL, type Level } from "@/lib/viral";
import { paketLabel } from "./AlertStrip";
import { useShellSnapshot } from "./ShellData";

const BUTTON_TONE: Record<Level | "none", string> = {
  krisis: "border-negative/45 bg-negative-soft text-negative-fg",
  siaga: "border-negative/45 bg-negative-soft text-negative-fg",
  waspada: "border-gold/45 bg-gold-soft text-gold-fg",
  none: "border-line-strong bg-neutral-soft text-neutral-fg",
};
const DOT: Record<Level | "none", string> = {
  krisis: "bg-negative-strong",
  siaga: "bg-negative",
  waspada: "bg-gold",
  none: "bg-neutral-mark",
};
const VALUE_TEXT: Record<Level | "none", string> = {
  krisis: "text-negative-fg",
  siaga: "text-negative-fg",
  waspada: "text-gold-fg",
  none: "text-fg",
};

const WIB_CLOCK = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const everySecond = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
const nowSecond = () => Math.floor(Date.now() / 1000);

/** Live WIB clock with seconds; only mounted inside the open popover, so it never renders on the server. */
function Clock() {
  const t = useSyncExternalStore(everySecond, nowSecond, () => 0);
  return <time className="num text-fg">{WIB_CLOCK.format(t * 1000)} WIB</time>;
}

/**
 * Top-bar status button (dot + "SIAGA · 19 Okt") for the selected date, opening the "Status & info paket" popover:
 * national level + note, edition, data cut-off, the running edition's freeze moment, live WIB clock.
 */
export function StatusMenu({ running }: { running: Running | null }) {
  const { snap, loading } = useShellSnapshot();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!snap) return null;
  const s = snap.status;
  const tone = s.level ?? "none";
  const level = s.level ? LEVEL_LABEL[s.level] : "Tanpa level";
  const day = fmtDate(s.date, "d MMM");
  const live = running?.date === s.date ? running : null;

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="status-info"
        aria-busy={loading || undefined}
        aria-label={`Status & info paket: ${level} · ${day}`}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border px-3 font-display text-xs font-extrabold tracking-[0.08em] uppercase",
          "transition-[filter,opacity] duration-[var(--dur-fast)] hover:brightness-110 aria-expanded:shadow-[var(--glow)]",
          BUTTON_TONE[tone],
          loading && "opacity-70",
        )}
      >
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[tone])} />
        <span aria-hidden className="hidden whitespace-nowrap sm:inline">
          {level} · <span className="num">{day}</span>
        </span>
      </button>
      {open && (
        <div
          id="status-info"
          role="dialog"
          aria-label="Status & info paket"
          className="fixed inset-x-4 top-[calc(var(--topbar-h)-4px)] z-40 origin-top-right sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[340px] animate-[rise-in_var(--dur-fast)_var(--ease-out)] rounded-[var(--radius-lg)] border border-line bg-surface-2 p-4 shadow-2"
        >
          <p className="eyebrow">Status nasional</p>
          <p className={cn("mt-1 font-mono text-2xl leading-8 font-extrabold uppercase", VALUE_TEXT[tone])}>
            {level}
            {s.level && <span className="ml-2 text-sm font-semibold text-fg-muted">{LEVEL_CODE[s.level]}</span>}
          </p>
          {s.note && <p className="mt-1 text-sm text-pretty text-fg-muted">{s.note}</p>}
          <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
            <dt className="label-caps pt-0.5">Paket</dt>
            <dd className="text-fg">{paketLabel(s)}</dd>
            <dt className="label-caps pt-0.5">Data per</dt>
            <dd className="num text-fg">{s.asOf ? fmtDateTime(s.asOf) : NO_DATA}</dd>
            {live && (
              <>
                <dt className="label-caps pt-0.5">Momen</dt>
                <dd className="text-fg">Edisi berjalan, {runningNote(live)} WIB</dd>
              </>
            )}
            <dt className="label-caps pt-0.5">Jam</dt>
            <dd>
              <Clock />
            </dd>
          </dl>
        </div>
      )}
    </div>
  );
}
