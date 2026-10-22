"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SectionLegend } from "@/components/ui";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";

export interface TrendSeries {
  key: string;
  label: string;
  /** Token colour of the entity (same in both panels). */
  color: string;
}

/** One row per day: `<key>` = mentions, `<key>Net` = net % (null when too few labelled articles). */
export type TrendRow = { day: string } & Record<string, number | string | null>;

const tick = { fontSize: 12, fill: "var(--fg-subtle)", fontFamily: "var(--font-mono, ui-monospace)" };
const margin = { top: 8, right: 16, bottom: 0, left: 0 };

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: { dataKey?: string | number; value?: number | null; color?: string }[];
  series: TrendSeries[];
  kind: "count" | "net";
}

function Tip({ active, label, payload, series, kind }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[var(--radius-sm)] border border-line bg-surface-2 px-3 py-2 text-sm shadow-2">
      <p className="text-xs text-fg-subtle">{fmtDate(String(label), "EEEE, d MMM yyyy")}</p>
      {series.map((s) => {
        const v = payload.find((p) => p.dataKey === (kind === "net" ? `${s.key}Net` : s.key))?.value ?? null;
        return (
          <p key={s.key} className="flex items-center gap-2 text-fg">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />
            <span className="text-fg-muted">{s.label}</span>
            <span className="num ml-auto pl-3 font-semibold">
              {v === null ? "Belum cukup label" : kind === "net" ? fmtSigned(v, { digits: 0 }) : `${fmtNumber(v)} berita`}
            </span>
          </p>
        );
      })}
    </div>
  );
}

/**
 * Mentions per day (bars) above net news sentiment per day (line, −100..100), on one shared day axis: two panels,
 * never a dual axis. Two series (Bandingkan) get a legend; one series is named by the panel captions.
 */
export function MentionTrend({ rows, series, summary }: { rows: TrendRow[]; series: TrendSeries[]; summary: string }) {
  const hasNet = rows.some((r) => series.some((s) => r[`${s.key}Net`] !== null));
  const dayTick = (d: string) => fmtDate(d, "d MMM");
  return (
    <figure aria-label={summary} className="space-y-3">
      {series.length > 1 && <SectionLegend items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      <p className="label-caps">Berita per hari</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={margin} barCategoryGap="24%" barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="day" tick={tick} axisLine={false} tickLine={false} tickMargin={8} tickFormatter={dayTick} interval="preserveStartEnd" minTickGap={12} />
            <YAxis tick={tick} axisLine={false} tickLine={false} width={40} allowDecimals={false} tickFormatter={(v: number) => fmtNumber(v)} />
            <Tooltip cursor={{ fill: "var(--sunken)" }} content={<Tip series={series} kind="count" />} />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="label-caps">Net sentimen berita per hari</p>
      {hasNet ? (
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={margin}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="day" tick={tick} axisLine={false} tickLine={false} tickMargin={8} padding={{ left: 20, right: 20 }} tickFormatter={dayTick} interval="preserveStartEnd" minTickGap={12} />
              <YAxis
                tick={tick}
                axisLine={false}
                tickLine={false}
                width={40}
                domain={[-100, 100]}
                ticks={[-100, -50, 0, 50, 100]}
                tickFormatter={(v: number) => fmtSigned(v, { digits: 0 })}
              />
              <ReferenceLine y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
              <Tooltip cursor={{ stroke: "var(--line-strong)" }} content={<Tip series={series} kind="net" />} />
              {series.map((s) => (
                <Line
                  key={s.key}
                  dataKey={`${s.key}Net`}
                  type="linear"
                  stroke={s.color}
                  strokeWidth={2}
                  dot={{ r: 4, fill: s.color, stroke: "var(--surface)", strokeWidth: 2 }}
                  activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-fg-subtle">Belum ada hari dengan cukup berita berlabel sentimen.</p>
      )}
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
