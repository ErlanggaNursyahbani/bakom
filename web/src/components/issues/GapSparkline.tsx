import { runs } from "./period";

/**
 * VM sparkline over a fixed set of days that keeps gaps visible: the line breaks where a day has no data
 * (a lone day is a dot) and a hairline baseline shows the whole period. Fixed 0–100 domain, no axes.
 */
export function GapSparkline({ values, label, width = 112, height = 28 }: { values: (number | null)[]; label: string; width?: number; height?: number }) {
  const pad = 3;
  const x = (i: number) => pad + (values.length > 1 ? (i / (values.length - 1)) * (width - pad * 2) : (width - pad * 2) / 2);
  const y = (v: number) => height - pad - (Math.max(0, Math.min(100, v)) / 100) * (height - pad * 2);
  const segments = runs(values);
  const lastIdx = segments.at(-1)?.[1];
  return (
    <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="var(--line)" strokeWidth="1" />
      {segments.map(([a, b]) =>
        a === b ? null : (
          <path
            key={a}
            d={values
              .slice(a, b + 1)
              .map((v, k) => `${k ? "L" : "M"}${x(a + k).toFixed(1)},${y(v!).toFixed(1)}`)
              .join(" ")}
            fill="none"
            stroke="var(--chart-1)"
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ),
      )}
      {segments
        .filter(([a, b]) => a === b || b === lastIdx)
        .map(([, b]) => (
          <circle key={b} cx={x(b)} cy={y(values[b]!)} r="2.5" fill="var(--chart-1)" />
        ))}
    </svg>
  );
}
