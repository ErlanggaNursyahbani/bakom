"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { fmtNumber, fmtSigned } from "@/lib/format";
import { netTone } from "./model";
import { labelWidth, mapDomain, placeLabels, spreadBubbles, ticks, type Box, type Mark } from "./mapLayout";

export interface MapPoint {
  key: string;
  /** Number shared with the table's "#" column. */
  no: number;
  label: string;
  vm: number;
  net: number;
  href: string;
}

/** Container width below which the map switches to numbered bubbles + a numbered legend (old v4.5: ≤700px). */
const PHONE_MAX = 700;

const TONE = {
  positive: { mark: "var(--positive)", soft: "color-mix(in oklab, var(--positive) 30%, var(--surface))" },
  negative: { mark: "var(--negative)", soft: "color-mix(in oklab, var(--negative) 30%, var(--surface))" },
  neutral: { mark: "var(--neutral-mark)", soft: "color-mix(in oklab, var(--neutral-mark) 30%, var(--surface))" },
};

const QUADRANTS = [
  ["RAMAI · KONTRA → prioritas respons", "RAMAI · KONTRA", "var(--negative-fg)"],
  ["RAMAI · PRO → amplifikasi", "RAMAI · PRO", "var(--positive-fg)"],
  ["SEPI · KONTRA → pantau", "SEPI · KONTRA", "var(--fg-muted)"],
  ["SEPI · PRO → jaga momentum", "SEPI · PRO", "var(--fg-muted)"],
] as const;

const MONO = { fontFamily: "var(--font-mono)" };
const describe = (p: MapPoint) => `VM ${fmtNumber(p.vm, { digits: 1 })} · net ${fmtSigned(p.net, { digits: 0 })}`;

/**
 * "Peta prioritas: Viral Meter × net sentimen" (old COMINT v4.5). Drawn at the container's real width so text stays
 * 12–14px: names placed without collisions (leader lines when moved away) on wide screens; numbered bubbles plus a
 * numbered legend on narrow ones. Every mark is a link to the program; the portfolio table is the text alternative.
 */
export function PriorityMap({ points, watch, netLabel }: { points: MapPoint[]; watch: number; netLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Client-side navigation for the SVG links; modified clicks keep the browser's behaviour (new tab etc.).
  const go = (href: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.push(href);
  };

  const phone = width !== null && width < PHONE_MAX;
  const sorted = [...points].sort((a, b) => a.no - b.no);
  return (
    <div ref={ref} className="min-w-0">
      {width === null ? (
        <div aria-hidden className="h-[520px] animate-pulse rounded-[var(--radius-md)] bg-sunken/60 min-[701px]:h-[560px]" />
      ) : (
        <Plot points={sorted} width={width} phone={phone} watch={watch} netLabel={netLabel} go={go} />
      )}
      {phone && (
        <ol aria-label="Nomor pada peta" className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {sorted.map((p) => (
            <li key={p.key}>
              <Link
                href={p.href}
                className="flex min-h-10 items-center gap-2 rounded-[var(--radius-sm)] px-1 text-sm hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span
                  aria-hidden
                  className="num grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-fg"
                  style={{ background: TONE[netTone(p.net)].soft, boxShadow: `inset 0 0 0 1.5px ${TONE[netTone(p.net)].mark}` }}
                >
                  {p.no}
                </span>
                <span className="min-w-0 flex-1 font-semibold text-fg">
                  <span className="sr-only">{p.no}. </span>
                  {p.label}
                </span>
                <span className="num shrink-0 text-xs text-fg-subtle">{describe(p)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Plot({
  points,
  width: W,
  phone,
  watch,
  netLabel,
  go,
}: {
  points: MapPoint[];
  width: number;
  phone: boolean;
  watch: number;
  netLabel: string;
  go: (href: string) => (e: MouseEvent) => void;
}) {
  const H = phone ? 520 : 560;
  const [L, R, T, B] = phone ? [40, 12, 12, 48] : [64, 24, 16, 56];
  const fs = phone ? 12 : 13;
  const d = mapDomain(points.map((p) => ({ x: p.net, y: p.vm })), watch);
  const [x0, x1] = d.x;
  const [y0, y1] = d.y;
  const sx = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const plot: Box = { x1: L, y1: T, x2: W - R, y2: H - B };
  const xStep = phone ? (x1 <= 50 ? 25 : 50) : x1 <= 50 ? 10 : 20;
  const yStep = phone ? 20 : 10;
  const watchY = sy(watch);
  const watchText = `VM ${fmtNumber(watch)} · ambang pantau`;

  // Fixed captions block label spots: the four corners and the watch-line label.
  const capW = (t: string) => labelWidth(t, fs) * 1.18;
  const corners = QUADRANTS.map((q) => (phone ? q[1] : q[0]));
  const blocked: Box[] = [
    { x1: L, y1: T, x2: L + 10 + capW(corners[0]), y2: T + 26 },
    { x1: W - R - 10 - capW(corners[1]), y1: T, x2: W - R, y2: T + 26 },
    { x1: L, y1: H - B - 28, x2: L + 10 + capW(corners[2]), y2: H - B },
    { x1: W - R - 10 - capW(corners[3]), y1: H - B - 28, x2: W - R, y2: H - B },
    { x1: L, y1: watchY - 22, x2: L + 12 + capW(watchText), y2: watchY - 2 },
  ];

  const r = phone ? 12 : 8;
  const raw: Mark[] = points.map((p) => ({ cx: sx(p.net), cy: sy(p.vm), r }));
  const marks = phone ? spreadBubbles(raw, plot) : raw;
  const spots = phone ? null : placeLabels(marks, points.map((p) => labelWidth(p.label)), blocked, plot);

  const corner = (i: number, x: number, y: number, anchor: "start" | "end") => (
    <text key={i} x={x} y={y} textAnchor={anchor} fontSize={fs} fontWeight={800} letterSpacing="0.04em" fill={QUADRANTS[i][2]}>
      {corners[i]}
    </text>
  );

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label={`Peta prioritas: Viral Meter × ${netLabel}, ${points.length} program`}
      className="block max-w-full select-none"
    >
      <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="var(--sunken)" fillOpacity={0.45} stroke="var(--line)" />
      <rect x={L} y={T} width={sx(0) - L} height={watchY - T} fill="var(--negative-soft)" />
      <rect x={sx(0)} y={T} width={W - R - sx(0)} height={watchY - T} fill="var(--positive-soft)" />

      {ticks(x0, x1, xStep).map((v) => (
        <g key={`x${v}`} aria-hidden>
          <line
            x1={sx(v)}
            x2={sx(v)}
            y1={T}
            y2={H - B}
            stroke={v === 0 ? "var(--line-strong)" : "var(--chart-grid)"}
            strokeDasharray={v === 0 ? "5 4" : undefined}
          />
          {/* End ticks align inward so "+100" is not cut at the plot edge. */}
          <text
            x={sx(v)}
            y={H - B + 18}
            textAnchor={v === x0 ? "start" : v === x1 ? "end" : "middle"}
            fontSize={12}
            fill="var(--fg-subtle)"
            style={MONO}
          >
            {v > 0 ? `+${v}` : v}
          </text>
        </g>
      ))}
      {ticks(y0, y1, yStep).map((v) => (
        <g key={`y${v}`} aria-hidden>
          <line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="var(--chart-grid)" />
          <text x={L - 8} y={sy(v) + 4} textAnchor="end" fontSize={12} fill="var(--fg-subtle)" style={MONO}>
            {v}
          </text>
        </g>
      ))}

      <g aria-hidden>
        <line x1={L} x2={W - R} y1={watchY} y2={watchY} stroke="var(--gold)" strokeWidth={1.5} strokeDasharray="6 4" />
        <text x={L + 8} y={watchY - 6} fontSize={12} fontWeight={800} fill="var(--gold-fg)">
          {watchText}
        </text>
        {corner(0, L + 10, T + 18, "start")}
        {corner(1, W - R - 10, T + 18, "end")}
        {corner(2, L + 10, H - B - 10, "start")}
        {corner(3, W - R - 10, H - B - 10, "end")}
        <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize={fs} fill="var(--fg-muted)">
          {`← kontra · ${netLabel} · pro →`}
        </text>
        <text
          x={14}
          y={(T + H - B) / 2}
          textAnchor="middle"
          fontSize={fs}
          fill="var(--fg-muted)"
          transform={`rotate(-90 14 ${(T + H - B) / 2})`}
        >
          Viral Meter (VM) →
        </text>
      </g>

      {spots?.map((s, i) =>
        s.leader ? (
          <line
            key={`l${points[i].key}`}
            aria-hidden
            x1={marks[i].cx}
            y1={marks[i].cy}
            x2={s.leader.x}
            y2={s.leader.y}
            stroke="var(--fg-subtle)"
            strokeOpacity={0.6}
          />
        ) : null,
      )}

      {points.map((p, i) => {
        const m = marks[i];
        const tone = TONE[netTone(p.net)];
        const s = spots?.[i];
        return (
          <a
            key={p.key}
            href={p.href}
            onClick={go(p.href)}
            aria-label={`${p.no}. ${p.label}: ${describe(p)}`}
            className="group cursor-pointer outline-none"
          >
            <title>{`${p.no}. ${p.label} · ${describe(p)}`}</title>
            <circle
              cx={m.cx}
              cy={m.cy}
              r={m.r + 4}
              fill="none"
              stroke="var(--ring)"
              strokeWidth={2}
              className="opacity-0 group-hover:opacity-60 group-focus-visible:opacity-100"
            />
            <circle cx={m.cx} cy={m.cy} r={m.r} fill={tone.soft} stroke={tone.mark} strokeWidth={2} />
            {phone ? (
              <text x={m.cx} y={m.cy + 4} textAnchor="middle" fontSize={12} fontWeight={800} fill="var(--fg)" style={MONO}>
                {p.no}
              </text>
            ) : (
              s && (
                <text
                  x={s.x}
                  y={s.y}
                  textAnchor={s.anchor}
                  fontSize={13}
                  fontWeight={700}
                  fill="var(--fg)"
                  stroke="var(--surface)"
                  strokeWidth={3}
                  paintOrder="stroke"
                  className="group-hover:underline group-focus-visible:underline"
                >
                  {p.label}
                </text>
              )
            )}
          </a>
        );
      })}
    </svg>
  );
}
