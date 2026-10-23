"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import { marquee } from "@/lib/motion";
import type { ShellStatus, TickerItem } from "@/lib/queries/shell";
import { LEVEL_CODE, LEVEL_LABEL, type Level, type Tier } from "@/lib/viral";
import { useShellSnapshot } from "./ShellData";

const TIER_TEXT: Record<Tier, string> = { red: "text-negative-fg", gold: "text-gold-fg", grey: "text-fg" };
const LEVEL_DOT: Record<Level, string> = { krisis: "bg-negative-strong", siaga: "bg-negative", waspada: "bg-gold" };

/** Strip tone from the most severe issue shown: red only when something is Siaga/Krisis. */
const STRIP_TONE = {
  alarm: {
    strip: "border-negative/25 bg-[linear-gradient(90deg,var(--negative-soft),transparent_70%)]",
    label: "border-negative/30 bg-negative-soft text-negative-fg",
    dot: "bg-negative",
    btn: "border-negative/25 hover:bg-negative-soft",
  },
  waspada: {
    strip: "border-gold/25 bg-[linear-gradient(90deg,var(--gold-soft),transparent_70%)]",
    label: "border-gold/30 bg-gold-soft text-gold-fg",
    dot: "bg-gold",
    btn: "border-gold/25 hover:bg-gold-soft",
  },
  calm: {
    strip: "border-line bg-[linear-gradient(90deg,var(--neutral-soft),transparent_70%)]",
    label: "border-line bg-neutral-soft text-neutral-fg",
    dot: "bg-neutral-mark",
    btn: "border-line hover:bg-neutral-soft",
  },
} as const;

/** "Edisi kurasi · Senin, 19 Okt 2026" / "Edisi pipeline (Viral Meter) · Kamis, 22 Okt 2026" */
export const paketLabel = (s: ShellStatus) =>
  `${s.kind === "curated" ? "Edisi kurasi" : "Edisi pipeline (Viral Meter)"} · ${fmtDate(s.date, "EEEE, d MMM yyyy")}`;

function Items({ items, paket, hidden = false }: { items: TickerItem[]; paket: string; hidden?: boolean }) {
  return (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {items.map((a) => (
        <li key={a.key} className="flex items-center gap-2 pr-10 text-sm whitespace-nowrap text-fg-muted">
          <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", a.level ? LEVEL_DOT[a.level] : "bg-neutral-mark")} />
          <Link
            href={a.href}
            tabIndex={hidden ? -1 : undefined}
            className={cn("font-bold underline-offset-4 hover:underline", a.tier ? TIER_TEXT[a.tier] : "text-fg")}
          >
            {a.label}
          </Link>
          {a.vm !== null && (
            <span className="num text-fg">
              VM {fmtNumber(a.vm, { digits: 1 })}
              {a.delta !== null && <span className="text-fg-muted"> (Δ {fmtSigned(a.delta)})</span>}
            </span>
          )}
          {a.level && (
            <span>
              · {LEVEL_LABEL[a.level]} ({LEVEL_CODE[a.level]})
            </span>
          )}
        </li>
      ))}
      <li className="meta flex items-center pr-10 whitespace-nowrap">{paket}</li>
    </ul>
  );
}

/**
 * LIVE ALERT strip under the top bar: the top issues of every level on the selected date (name coloured by VM
 * tier), then the edition label. Scrolls only when the list is wider than the strip; pauses on hover, on keyboard
 * focus and with the button. Static (scrollable) under reduced motion. Hidden when the date has no issues.
 */
export function AlertStrip() {
  const { snap, loading } = useShellSnapshot();
  const items = snap?.ticker;
  const paket = snap ? paketLabel(snap.status) : "";
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const tween = useRef<ReturnType<typeof marquee>>(null);
  const [moving, setMoving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  // Read inside the resize callback, so a tween rebuilt on resize stays paused.
  const stopped = useRef(false);

  // Animate only when one copy of the list overflows the strip; re-check on resize.
  useEffect(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return;
    const check = () => {
      const copy = tr.firstElementChild as HTMLElement | null;
      const overflow = !!copy && copy.offsetWidth > vp.clientWidth;
      tween.current?.progress(0).kill(); // back to x = 0 before rebuilding or going static
      tween.current = overflow ? marquee(tr, copy.offsetWidth) : null;
      if (stopped.current) tween.current?.pause();
      setMoving(!!tween.current);
    };
    const ro = new ResizeObserver(check);
    ro.observe(vp);
    return () => {
      ro.disconnect();
      tween.current?.progress(0).kill();
      tween.current = null;
    };
  }, [items, paket]);

  useEffect(() => {
    stopped.current = paused || held;
    if (stopped.current) tween.current?.pause();
    else tween.current?.play();
  }, [paused, held]);

  if (!items?.length) return null;
  const top = items[0].level; // ticker is sorted most severe first
  const tone = STRIP_TONE[top === "siaga" || top === "krisis" ? "alarm" : top === "waspada" ? "waspada" : "calm"];
  return (
    <section
      aria-label="Isu teratas"
      aria-busy={loading || undefined}
      className={cn("flex h-10 items-stretch border-b", tone.strip)}
    >
      <p className={cn("flex shrink-0 items-center gap-2 border-r px-3 font-display text-xs font-black tracking-[0.14em] uppercase md:px-4", tone.label)}>
        <span aria-hidden className={cn("size-2 rounded-full", tone.dot)} />
        Live alert
      </p>
      <div
        ref={viewport}
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className={cn("relative min-w-0 flex-1 pl-4 [scrollbar-width:none]", moving ? "overflow-hidden" : "overflow-x-auto")}
      >
        <div ref={track} className="flex h-full w-max items-center">
          <Items items={items} paket={paket} />
          {moving && <Items items={items} paket={paket} hidden />}
        </div>
      </div>
      {moving && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Jalankan pita peringatan" : "Jeda pita peringatan"}
          className={cn(
            "inline-flex w-10 shrink-0 items-center justify-center border-l text-fg-muted transition-colors duration-[var(--dur-fast)] hover:text-fg",
            tone.btn,
          )}
        >
          {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
        </button>
      )}
    </section>
  );
}
