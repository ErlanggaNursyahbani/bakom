"use client";

import { useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";
import { countUp, revealChildren } from "@/lib/motion";
import { fmtNumber } from "@/lib/format";

export interface RevealProps {
  /** Element to render. Default "div". */
  as?: ElementType;
  className?: string;
  children: ReactNode;
}

/**
 * Section entrance: direct children rise in, staggered (≤ 300ms total). Use for lists and
 * section groups that appear as a set — not around the page h1 (LCP) and not on every section.
 */
export function Reveal({ as: Tag = "div", className, children }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => (ref.current ? revealChildren(ref.current) : undefined), []);
  return (
    <Tag ref={ref} data-motion="reveal" className={className}>
      {children}
    </Tag>
  );
}

/** KPI count-up. Renders the final id-ID text on the server; counts from 0 once on mount. */
export function CountUp({ value, digits, text }: { value: number; digits?: number; text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const d = digits ?? (Number.isInteger(value) ? 0 : 1);
    return countUp(ref.current, value, (n) => fmtNumber(n, { digits: d }), text);
  }, [value, digits, text]);
  // Reserve the final width (mono digits) so counting never shifts the unit or delta.
  return (
    <span ref={ref} data-countup="" className="inline-block" style={{ minWidth: `${text.length}ch` }}>
      {text}
    </span>
  );
}
