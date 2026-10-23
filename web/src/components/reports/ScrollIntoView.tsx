"use client";

import { useEffect } from "react";

/** Scrolls the element with `id` into view once on load (the ⌘K "Report cepat" target on /laporan). */
export function ScrollIntoView({ id }: { id: string }) {
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  }, [id]);
  return null;
}
