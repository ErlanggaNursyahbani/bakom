import type { IssueRow } from "@/components/issues/model";
import { addDays } from "@/lib/range";

// Command Overview's fixed sizes, shared by the server sections (./Sections, ./DetailPanels) and the OLR payload.

/** Issues shown in "Viral Meter · isu teratas" and "Isu kritis". */
export const TOP_ISSUES = 5;
/** Issue layers offered on the province map besides "Semua isu". */
export const MAP_LAYERS = 4;
/** Recommendations per critical issue. */
export const RECS = 3;
/** Days of Viral Meter the "Peta isu" heatmap looks back over, including the edition. */
export const HEAT_DAYS = 7;
/** Issues in "Media monitoring · Terbaru per isu". */
export const LIVE_ISSUES = 5;
/** "Bukti terbaru" articles. */
export const KEY_ARTICLES = 8;

/** The heatmap's span: HEAT_DAYS ending at the edition. */
export const heatSpan = (date: string) => ({ from: addDays(date, -(HEAT_DAYS - 1)), to: date });

/** The edition's issues with a VM, highest first (the order of both top-5 sections). */
export const topByVm = (issues: readonly IssueRow[], n: number) =>
  issues.filter((r) => r.vm !== null).sort((a, b) => b.vm! - a.vm!).slice(0, n);
