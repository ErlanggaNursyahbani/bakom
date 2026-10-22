"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui";

const DAYS = "details[data-day]";

/** "Buka semua / Tutup semua" for the day folds inside #`target`; follows folds toggled one by one. */
export function FoldAllButton({ target }: { target: string }) {
  const [allOpen, setAllOpen] = useState(false);
  useEffect(() => {
    const root = document.getElementById(target);
    if (!root) return;
    const sync = () => setAllOpen([...root.querySelectorAll<HTMLDetailsElement>(DAYS)].every((d) => d.open));
    sync();
    root.addEventListener("toggle", sync, true); // toggle doesn't bubble: listen in the capture phase
    return () => root.removeEventListener("toggle", sync, true);
  }, [target]);
  const toggleAll = () => {
    for (const d of document.getElementById(target)?.querySelectorAll<HTMLDetailsElement>(DAYS) ?? []) d.open = !allOpen;
  };
  return (
    <button type="button" aria-controls={target} aria-expanded={allOpen} onClick={toggleAll} className={buttonClass("ghost", "sm")}>
      {allOpen ? "Tutup semua" : "Buka semua"}
    </button>
  );
}
