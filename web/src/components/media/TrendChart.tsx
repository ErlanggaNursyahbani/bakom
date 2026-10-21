"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import type { TrendPoint } from "./model";

const tick = {
  fontSize: 12,
  fill: "var(--fg-subtle)",
  fontFamily: "var(--font-mono, ui-monospace)",
};

function dayLabel(day: string) {
  return fmtDate(day, "d MMM");
}

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: { value?: number | null }[];
  kind: "score" | "volume";
  unit?: string;
}

function Tip({ active, label, payload, kind, unit }: TipProps) {
  if (!active || !payload?.length) return null;
  const v = payload[0]?.value ?? null;
  return (
    <div className="rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-sm shadow-2">
      <p className="text-xs text-fg-subtle">{fmtDate(String(label), "EEEE, d MMM yyyy")}</p>
      <p className="num font-semibold text-fg">
        {v === null ? "Belum ada data" : kind === "score" ? fmtSigned(v) : `${fmtNumber(v)}${unit ? ` ${unit}` : ""}`}
      </p>
    </div>
  );
}

/** Symmetric-ish domain that always contains 0, rounded to tens. */
function scoreDomain(points: TrendPoint[]): [number, number] {
  const vals = points.map((p) => p.score).filter((v): v is number => v !== null);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  return [Math.floor((lo - 5) / 10) * 10, Math.ceil((hi + 5) / 10) * 10];
}

/**
 * 7-day trend as two aligned panels on one shared x-axis (no dual y-axis):
 * volume bars on top (only when the series exists), Score Narasi line below.
 * The section legend lives in the parent (one legend per section).
 */
export function TrendChart({ points, volumeUnit, summary }: { points: TrendPoint[]; volumeUnit?: string; summary: string }) {
  const hasVolume = points.some((p) => p.volume !== null);
  const margin = { top: 8, right: 24, bottom: 0, left: 0 };
  return (
    <figure aria-label={summary} className="space-y-2">
      {hasVolume && (
        <div className="h-28">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={margin} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="day" hide />
              <YAxis tick={tick} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => fmtNumber(v)} />
              <Tooltip cursor={{ fill: "var(--sunken)" }} content={<Tip kind="volume" unit={volumeUnit} />} />
              <Bar dataKey="volume" fill="var(--chart-2)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={margin}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="day"
              tick={tick}
              axisLine={false}
              tickLine={false}
              tickFormatter={dayLabel}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              tick={tick}
              axisLine={false}
              tickLine={false}
              width={44}
              domain={scoreDomain(points)}
              tickFormatter={(v: number) => fmtSigned(v, { digits: 0 })}
            />
            <ReferenceLine y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
            <Tooltip cursor={{ stroke: "var(--line-strong)" }} content={<Tip kind="score" />} />
            <Line
              dataKey="score"
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={{
                r: 3,
                fill: "var(--chart-1)",
                stroke: "var(--surface)",
                strokeWidth: 2,
              }}
              activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
