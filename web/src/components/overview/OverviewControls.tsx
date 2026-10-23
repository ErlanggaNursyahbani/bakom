"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, Copy } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";

/** "Salin": copies the Arahan as numbered plain text. */
export function CopyButton({ text }: { text: string }) {
  const { toast } = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast("Arahan tindakan disalin", "success");
    } catch {
      toast("Browser tidak mengizinkan menyalin. Salin manual dari daftar.", "error");
    }
  }
  return (
    <Button variant="secondary" icon={<Copy aria-hidden />} onClick={copy}>
      Salin
    </Button>
  );
}

export interface CriticalTab {
  key: string;
  label: string;
  /** Dot colour (VM tier fill). */
  dot: string;
  panel: ReactNode;
}

/**
 * "Isu kritis" tabs (old v4.0 segmented control): one tab per issue, ←/→ (and Home/End) move between them.
 * Every panel is server-rendered; only the selected one is shown.
 */
export function CriticalTabs({ tabs, label }: { tabs: CriticalTab[]; label: string }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  function go(i: number) {
    const n = (i + tabs.length) % tabs.length;
    setActive(n);
    refs.current[n]?.focus();
  }
  function onKey(e: KeyboardEvent) {
    const move = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    go(move);
  }

  return (
    <div>
      <div role="tablist" aria-label={label} onKeyDown={onKey} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel-${i}`}
            aria-selected={i === active}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 font-display text-sm font-extrabold whitespace-nowrap transition-colors duration-[var(--dur-fast)]",
              i === active
                ? "border-accent-line bg-accent-soft text-accent-fg"
                : "border-line bg-surface text-fg-muted hover:border-accent-line hover:text-fg",
            )}
          >
            <span aria-hidden className="size-2 rounded-full" style={{ background: t.dot }} />
            <span className="num">{i + 1}</span>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.key} role="tabpanel" id={`${id}-panel-${i}`} aria-labelledby={`${id}-tab-${i}`} hidden={i !== active} className="mt-4">
          {t.panel}
        </div>
      ))}
    </div>
  );
}

const PANELS = "details[data-detail]";

/**
 * Header control of the Detail section: "Buka semua / Tutup semua". Links to `#detail-<id>` anywhere on the page
 * (the Viral Meter cards) open that panel before the browser scrolls to it.
 */
export function DetailToggleAll() {
  const [allOpen, setAllOpen] = useState(false);

  useEffect(() => {
    const panels = () => [...document.querySelectorAll<HTMLDetailsElement>(PANELS)];
    const sync = () => setAllOpen(panels().every((d) => d.open));
    const openHash = () => {
      const el = location.hash.startsWith("#detail-") ? document.getElementById(location.hash.slice(1)) : null;
      if (el instanceof HTMLDetailsElement) {
        el.open = true;
        el.scrollIntoView({ block: "start" });
      }
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#detail-"]');
      const el = a && document.getElementById(a.getAttribute("href")!.slice(1));
      if (el instanceof HTMLDetailsElement) el.open = true;
    };
    openHash();
    sync();
    const list = panels();
    list.forEach((d) => d.addEventListener("toggle", sync));
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", openHash);
    return () => {
      list.forEach((d) => d.removeEventListener("toggle", sync));
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", openHash);
    };
  }, []);

  function toggle() {
    const next = !allOpen;
    document.querySelectorAll<HTMLDetailsElement>(PANELS).forEach((d) => (d.open = next));
    setAllOpen(next);
  }

  return (
    <Button variant="secondary" icon={allOpen ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />} onClick={toggle}>
      {allOpen ? "Tutup semua" : "Buka semua"}
    </Button>
  );
}
