"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { NO_DATA, fmtDate, fmtNumber } from "@/lib/format";

export interface VmTrendPoint {
  date: string;
  vm: number | null;
}

const TICK = { fontSize: 12, fill: "var(--fg-subtle)", fontFamily: "var(--font-mono)" };

/** VM of one issue across editions: one series, fixed 0–100 axis, dashed tier thresholds. Null days stay gaps. */
export function VmTrendChart({ points, gold, red, label }: { points: VmTrendPoint[]; gold: number; red: number; label: string }) {
  return (
    <div role="img" aria-label={label} className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="date" tickFormatter={(d: string) => fmtDate(d, "d MMM")} tick={TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
          <YAxis domain={[0, 100]} ticks={[0, gold, red, 100]} tick={TICK} axisLine={false} tickLine={false} width={48} />
          {[gold, red].map((y) => (
            <ReferenceLine key={y} y={y} stroke="var(--line-strong)" strokeDasharray="4 3" />
          ))}
          <Tooltip
            cursor={{ stroke: "var(--line-strong)" }}
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 6,
              boxShadow: "var(--shadow-2)",
              fontSize: 12,
              color: "var(--fg)",
            }}
            labelFormatter={(d) => fmtDate(String(d))}
            formatter={(v) => [v === null || v === undefined ? NO_DATA : fmtNumber(Number(v), { digits: 1 }), "Viral Meter"]}
          />
          <Line
            type="monotone"
            dataKey="vm"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)", fill: "var(--chart-1)" }}
            activeDot={{ r: 5 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
