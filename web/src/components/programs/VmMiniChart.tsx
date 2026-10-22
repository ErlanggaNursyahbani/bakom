"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate, fmtNumber } from "@/lib/format";
import { TIER_LABEL, type Tier } from "@/lib/viral";
import type { VmDay } from "./model";

const TICK = { fontSize: 12, fill: "var(--fg-subtle)", fontFamily: "var(--font-mono, ui-monospace)" };

/** Tier marks (DESIGN.md §5): Rendah neutral, Sedang gold, Tinggi red. */
export const TIER_COLOR: Record<Tier, string> = {
  grey: "var(--neutral-mark)",
  gold: "var(--chart-2)",
  red: "var(--negative)",
};

interface DotProps {
  cx?: number | null;
  cy?: number | null;
  index?: number;
  payload?: VmDay;
}

function TierDot({ cx, cy, index, payload }: DotProps) {
  if (cx == null || cy == null || payload?.vm == null) return <g key={index} />;
  return (
    <circle
      key={index}
      cx={cx}
      cy={cy}
      r={4}
      fill={payload.tier ? TIER_COLOR[payload.tier] : "var(--chart-1)"}
      stroke="var(--surface)"
      strokeWidth={2}
    />
  );
}

function Tip({ active, payload }: { active?: boolean; payload?: { payload?: VmDay }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-sm shadow-2">
      <p className="text-xs text-fg-subtle">{fmtDate(p.date, "EEEE, d MMM yyyy")}</p>
      <p className="num font-semibold text-fg">
        {p.vm === null ? "Belum ada data" : `VM ${fmtNumber(p.vm, { digits: 1 })}${p.tier ? ` · ${TIER_LABEL[p.tier]}` : ""}`}
      </p>
    </div>
  );
}

/**
 * One program's Viral Meter across the range (small multiple): fixed 0–100 axis, dashed tier thresholds, a dot per
 * snapshot colored by its tier. Days without a snapshot are gaps. The section legend lives in the parent.
 */
export function VmMiniChart({ points, gold, red, label }: { points: VmDay[]; gold: number; red: number; label: string }) {
  return (
    <figure aria-label={label} className="h-32">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="date"
            tick={TICK}
            axisLine={false}
            tickLine={false}
            tickFormatter={(d: string) => fmtDate(d, "d MMM")}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis domain={[0, 100]} ticks={[0, gold, red, 100]} tick={TICK} axisLine={false} tickLine={false} width={32} />
          {[gold, red].map((y) => (
            <ReferenceLine key={y} y={y} stroke="var(--line-strong)" strokeDasharray="4 3" />
          ))}
          <Tooltip cursor={{ stroke: "var(--line-strong)" }} content={<Tip />} />
          <Line
            dataKey="vm"
            type="linear"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={TierDot}
            activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}
