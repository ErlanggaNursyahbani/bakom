"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate, fmtNumber } from "@/lib/format";
import type { DayVolume } from "./model";

const TICK = { fontSize: 12, fill: "var(--fg-subtle)", fontFamily: "var(--font-mono, ui-monospace)" };
/** Up to this many days every bar carries its value; beyond it the tooltip does. */
const LABEL_MAX_DAYS = 10;

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: { value?: number | null }[];
  partialDay: string | null;
  partialNote: string;
}

function Tip({ active, label, payload, partialDay, partialNote }: TipProps) {
  if (!active || !payload?.length) return null;
  const v = payload[0]?.value ?? null;
  const day = String(label);
  return (
    <div className="rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-sm shadow-2">
      <p className="text-xs text-fg-subtle">{fmtDate(day, "EEEE, d MMM yyyy")}</p>
      <p className="num font-semibold text-fg">{v === null ? "Belum ada data" : `${fmtNumber(v)} artikel`}</p>
      {day === partialDay && <p className="text-xs text-fg-subtle">{partialNote}</p>}
    </div>
  );
}

/**
 * Pipeline articles per news day across the selected range. Days without articles are gaps (no bar, "Belum ada
 * data" on hover), never zeros. `partialDay` = the still-running last day, drawn lighter and explained by
 * `partialNote` (preformatted on the server: no clock reads in render).
 */
export function VolumeBars({
  points,
  partialDay,
  partialNote,
  summary,
}: {
  points: DayVolume[];
  partialDay: string | null;
  partialNote: string;
  summary: string;
}) {
  const labelled = points.length <= LABEL_MAX_DAYS;
  return (
    <figure aria-label={summary} className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: labelled ? 20 : 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="date"
            tick={TICK}
            axisLine={false}
            tickLine={false}
            tickFormatter={(d: string) => fmtDate(d, "d MMM")}
            interval="preserveStartEnd"
            minTickGap={12}
          />
          <YAxis tick={TICK} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => fmtNumber(v)} />
          <Tooltip cursor={{ fill: "var(--sunken)" }} content={<Tip partialDay={partialDay} partialNote={partialNote} />} />
          <Bar dataKey="articles" fill="var(--chart-1)" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {points.map((p) => (
              <Cell key={p.date} fillOpacity={p.date === partialDay ? 0.45 : 1} />
            ))}
            {labelled && (
              <LabelList
                dataKey="articles"
                position="top"
                formatter={(v: unknown) => (typeof v === "number" ? fmtNumber(v) : "")}
                style={{ fontSize: 12, fill: "var(--fg-muted)", fontFamily: "var(--font-mono, ui-monospace)" }}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
