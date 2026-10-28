import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Uji OLR" };

/** OLR speed test: the pages below render in the browser from /api/olr/* JSON. No server-side data access here. */
export default function OlrTestLayout({ children }: { children: ReactNode }) {
  return children;
}
