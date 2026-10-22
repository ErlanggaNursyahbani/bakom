"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtNumber, fmtSigned } from "@/lib/format";
import { marquee } from "@/lib/motion";
import { LEVEL_CODE, LEVEL_LABEL, type Level } from "@/lib/viral";

export interface AlertItem {
  key: string;
  label: string;
  vm: number | null;
  delta: number | null;
  level: Level;
  href: string;
}

function Items({ items, hidden = false }: { items: AlertItem[]; hidden?: boolean }) {
  return (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {items.map((a) => (
        <li key={a.key} className="flex items-center gap-2 pr-10 text-sm whitespace-nowrap text-fg-muted">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-negative" />
          <Link
            href={a.href}
            tabIndex={hidden ? -1 : undefined}
            className="font-bold text-negative-fg underline-offset-4 hover:underline"
          >
            {a.label}
          </Link>
          {a.vm !== null && (
            <span className="num text-fg">
              VM {fmtNumber(a.vm, { digits: 1 })}
              {a.delta !== null && <span className="text-fg-muted"> ({fmtSigned(a.delta)})</span>}
            </span>
          )}
          <span>
            · {LEVEL_LABEL[a.level]} ({LEVEL_CODE[a.level]})
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * LIVE ALERT strip under the top bar: the latest edition's Siaga/Krisis issues. Scrolls only when the list is
 * wider than the strip; pauses on hover, on keyboard focus and with the button. Static (scrollable) under
 * reduced motion. The shell renders nothing when no issue qualifies.
 */
export function AlertStrip({ items }: { items: AlertItem[] }) {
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
  }, [items]);

  useEffect(() => {
    stopped.current = paused || held;
    if (stopped.current) tween.current?.pause();
    else tween.current?.play();
  }, [paused, held]);

  return (
    <section
      aria-label="Peringatan isu Siaga dan Krisis"
      className="flex h-10 items-stretch border-b border-negative/25 bg-[linear-gradient(90deg,var(--negative-soft),transparent_70%)]"
    >
      <p className="flex shrink-0 items-center gap-2 border-r border-negative/30 bg-negative-soft px-3 font-display text-xs font-black tracking-[0.14em] text-negative-fg uppercase md:px-4">
        <span aria-hidden className="size-2 rounded-full bg-negative" />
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
          <Items items={items} />
          {moving && <Items items={items} hidden />}
        </div>
      </div>
      {moving && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Jalankan pita peringatan" : "Jeda pita peringatan"}
          className="inline-flex w-10 shrink-0 items-center justify-center border-l border-negative/25 text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-negative-soft hover:text-fg"
        >
          {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
        </button>
      )}
    </section>
  );
}
