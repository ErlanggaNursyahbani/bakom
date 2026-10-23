"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate, fmtNumber } from "@/lib/format";
import type { ChronologyRow } from "./model";
import { TREND_COLORS } from "./topic";

const tick = { fontSize: 12, fill: "var(--fg-subtle)", fontFamily: "var(--font-mono, ui-monospace)" };

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: { dataKey?: string | number; value?: number | null; color?: string }[];
  names: Record<string, string>;
  partialDay: string | null;
}

function Tip({ active, label, payload, names, partialDay }: TipProps) {
  if (!active || !payload?.length) return null;
  // The running day's tail is its own line ("<key>~"): one row per issue.
  const byKey = new Map<string, { key: string; value: number; color?: string }>();
  for (const p of payload) {
    const key = String(p.dataKey).replace(/~$/, "");
    if (p.value !== null && p.value !== undefined && !byKey.has(key)) byKey.set(key, { key, value: p.value, color: p.color });
  }
  const rows = [...byKey.values()].sort((a, b) => b.value - a.value);
  return (
    <div className="min-w-48 rounded-[var(--radius-sm)] border border-line bg-surface-2 px-3 py-2 text-sm shadow-2">
      <p className="text-xs text-fg-subtle">
        {fmtDate(String(label), "EEEE, d MMM")}
        {label === partialDay && " · hari berjalan"}
      </p>
      {rows.length === 0 ? (
        <p className="text-fg-muted">Pipeline belum berjalan</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {rows.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 flex-1 truncate text-fg-muted">{names[p.key]}</span>
              <span className="num font-semibold text-fg">{fmtNumber(p.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Old COMINT "Tren 5 topik terbesar (artikel/hari)": one 2px line per issue for the five busiest chronology rows,
 * on one 0-based count axis. Days without pipeline data stay gaps; the running day (still counting) is reached by a
 * dashed segment and drawn as a hollow point. The section legend lives in the parent.
 */
export function TopicTrend({
  days,
  rows,
  partialDay,
  summary,
}: {
  days: string[];
  rows: ChronologyRow[];
  partialDay: string | null;
  summary: string;
}) {
  const top = rows.slice(0, TREND_COLORS.length);
  const last = days.length - 1;
  const tail = partialDay !== null && days[last] === partialDay;
  const data = days.map((day, i) =>
    Object.fromEntries([
      ["day", day],
      ...top.flatMap((r) => [
        [r.key, tail && i === last ? null : r.cells[i]],
        [`${r.key}~`, tail && i >= last - 1 ? r.cells[i] : null],
      ]),
    ]),
  );
  const names = Object.fromEntries(top.map((r) => [r.key, r.label]));
  return (
    <figure aria-label={summary} className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="day"
            tick={tick}
            axisLine={false}
            tickLine={false}
            tickFormatter={(d: string) => fmtDate(d, "d MMM")}
            interval="preserveStartEnd"
            minTickGap={12}
          />
          <YAxis
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={44}
            allowDecimals={false}
            domain={[0, "auto"]}
            tickFormatter={(v: number) => fmtNumber(v)}
          />
          <Tooltip cursor={{ stroke: "var(--line-strong)" }} content={<Tip names={names} partialDay={partialDay} />} />
          {top.flatMap((r, i) => [
            <Line
              key={r.key}
              dataKey={r.key}
              type="linear"
              stroke={TREND_COLORS[i]}
              strokeWidth={2}
              connectNulls={false}
              isAnimationActive={false}
              dot={{ r: 3, fill: TREND_COLORS[i], stroke: "var(--surface)", strokeWidth: 2 }}
              activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
            />,
            tail && (
              <Line
                key={`${r.key}~`}
                dataKey={`${r.key}~`}
                type="linear"
                stroke={TREND_COLORS[i]}
                strokeWidth={2}
                strokeDasharray="4 4"
                connectNulls={false}
                isAnimationActive={false}
                dot={(p: { cx?: number; cy?: number; index?: number }) =>
                  p.index === last && p.cx !== undefined && p.cy !== undefined && !Number.isNaN(p.cy) ? (
                    <circle key={p.index} cx={p.cx} cy={p.cy} r={4} fill="var(--surface)" stroke={TREND_COLORS[i]} strokeWidth={2} />
                  ) : (
                    <g key={p.index} />
                  )
                }
                activeDot={false}
              />
            ),
          ])}
        </LineChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
