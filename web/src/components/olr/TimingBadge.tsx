"use client";

import { useState, useSyncExternalStore } from "react";
import { lastTiming, subscribeTiming } from "@/lib/olr/client/core";

/**
 * Speed-test readout (OLR build only): round trip and wire size of the last /api call. Click to hide.
 */
export function TimingBadge() {
  const t = useSyncExternalStore(subscribeTiming, lastTiming, () => null);
  const [hidden, setHidden] = useState(false);
  if (!t || hidden) return null;
  return (
    <button
      type="button"
      onClick={() => setHidden(true)}
      title={`${t.method} ${t.path} · HTTP ${t.status} · klik untuk sembunyikan`}
      className="num fixed bottom-3 left-3 z-[90] max-w-[min(26rem,calc(100vw-1.5rem))] truncate rounded-full border border-line bg-surface/90 px-3 py-1 text-xs text-fg-muted shadow-1 backdrop-blur md:left-[calc(var(--rail-w)+0.75rem)] xl:left-[calc(var(--sidebar-w)+0.75rem)]"
    >
      <span className="font-bold text-fg">{t.ms} ms</span>
      {t.bytes !== null && ` · ${(t.bytes / 1024).toFixed(1)} KB`} · {t.path.replace(/^\/api\//, "")}
    </button>
  );
}
