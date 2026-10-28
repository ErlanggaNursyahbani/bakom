"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ExternalLink, MousePointerClick } from "lucide-react";
import { Drawer, EmptyState, InterimSentimentNote } from "@/components/ui";
import { safeUrl } from "@/components/issues/model";
import { spreadBubbles } from "@/components/programs/mapLayout";
import { cn } from "@/lib/cn";
import { fmtDateTime, fmtNumber, fmtSigned } from "@/lib/format";
import { ALL_LAYER, bandEdges, bandOf, type GeoHeadline, type GeoLayer, type ProvinceStat } from "@/lib/geo/mentions";
import { GEO_VIEWBOX, NEIGHBOUR_PATH, PROVINCE_SHAPES } from "@/lib/geo/shapes";

const NAME = new Map(PROVINCE_SHAPES.map((p) => [p.key, p.name]));
const { width: VW, height: VH } = GEO_VIEWBOX;
/** Sequential blue ramp (DESIGN §8): band 0 = no article; the busiest band is always --seq-6. */
const seqFill = (band: number, bands: number) => `var(--seq-${band === 0 ? 1 : 6 - bands + band})`;
const TOP = 8;
const MARKERS = 5;
/** Rank markers need room; below this map width the "paling disorot" list carries the ranks alone. */
const MARKER_MIN_WIDTH = 600;
const MARKER_R = 11;

function netText(p: ProvinceStat): string {
  return p.net === null ? (p.labelled ? `net — · sampel ${fmtNumber(p.labelled)} (<10)` : "belum berlabel") : `net ${fmtSigned(p.net, { digits: 0 })}`;
}
const netTone = (net: number | null) =>
  net === null ? "text-fg-subtle" : net >= 10 ? "text-positive-fg" : net <= -10 ? "text-negative-fg" : "text-fg-muted";

export interface ProvinceMapProps {
  layers: GeoLayer[];
  /** Layer from ?peta= (unknown → "Semua isu"). */
  initialLayer?: string;
  /** Issue key → its detail link with the page's date or range. */
  issueHrefs: Record<string, string>;
  /** OLR build: `headlines` are left out of the page payload and fetched when a province's drawer opens. */
  loadHeadlines?: (layer: string, province: string) => Promise<GeoHeadline[]>;
}

/**
 * "Sebaran isu & sentimen per provinsi": choropleth of pipeline articles naming each province (sequential blue by
 * band), layer chips per hot issue (?peta=), hover tooltip, click = drawer, and "Provinsi paling disorot".
 * Sentiment is never a fill colour: it is written next to each count (net, n<10 rule).
 */
export function ProvinceMap({ layers, initialLayer, issueHrefs, loadHeadlines }: ProvinceMapProps) {
  const [layerKey, setLayerKey] = useState(layers.some((l) => l.key === initialLayer) ? initialLayer! : ALL_LAYER);
  const [hover, setHover] = useState<{ key: string; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layer = layers.find((l) => l.key === layerKey) ?? layers[0];
  const stats = new Map(layer.provinces.map((p) => [p.key, p]));
  const edges = bandEdges(layer.provinces[0]?.articles ?? 0);
  const top = layer.provinces.slice(0, TOP);

  function pickLayer(key: string) {
    setLayerKey(key);
    setHover(null);
    const url = new URL(window.location.href);
    if (key === ALL_LAYER) url.searchParams.delete("peta");
    else url.searchParams.set("peta", key);
    window.history.replaceState(null, "", url);
  }

  const scale = width ? width / VW : 1;
  const markers =
    width >= MARKER_MIN_WIDTH
      ? spreadBubbles(
          top.slice(0, MARKERS).map((p) => {
            const s = PROVINCE_SHAPES.find((q) => q.key === p.key)!;
            return { cx: s.cx * scale, cy: s.cy * scale, r: MARKER_R };
          }),
          { x1: 0, y1: 0, x2: width, y2: VH * scale },
          3,
          8,
        )
      : [];

  const pointAt = (e: MouseEvent, key: string) => {
    const r = box.current!.getBoundingClientRect();
    setHover({ key, x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const focusAt = (key: string) => {
    const s = PROVINCE_SHAPES.find((q) => q.key === key)!;
    setHover({ key, x: s.cx * scale, y: s.cy * scale });
  };
  const onKey = (e: KeyboardEvent, key: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(key);
    }
  };

  const tip = hover && stats.get(hover.key);
  const sel = open ? stats.get(open) : undefined;
  const [fetched, setFetched] = useState<Record<string, GeoHeadline[]>>({});
  const want = sel && loadHeadlines ? `${layer.key}|${sel.key}` : null;
  useEffect(() => {
    if (!want || !loadHeadlines || fetched[want]) return;
    const [l, p] = want.split("|");
    loadHeadlines(l, p)
      .catch(() => [])
      .then((h) => setFetched((f) => ({ ...f, [want]: h })));
  }, [want, fetched, loadHeadlines]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Layer isu peta">
        {layers.map((l) => (
          <button
            key={l.key}
            type="button"
            aria-pressed={l.key === layer.key}
            onClick={() => pickLayer(l.key)}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-extrabold transition-colors duration-[var(--dur-fast)]",
              l.key === layer.key
                ? "border-accent-line bg-accent-soft text-accent-fg"
                : "border-line bg-surface text-fg-muted hover:border-accent-line hover:text-fg",
            )}
          >
            {l.label}
            <span className="num text-xs font-semibold text-fg-subtle">{fmtNumber(l.located)}</span>
          </button>
        ))}
        <span className="ml-auto hidden items-center gap-1.5 text-sm text-fg-subtle md:inline-flex">
          <MousePointerClick aria-hidden className="size-4" />
          arahkan atau klik provinsi
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2.8fr)_minmax(0,1fr)] lg:items-start">
        <figure className="min-w-0">
          <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
            <svg
              viewBox={`0 0 ${width || VW} ${(width || VW) * (VH / VW)}`}
              className="block h-auto w-full"
              role="group"
              aria-label={`Peta provinsi · ${layer.label}: ${fmtNumber(layer.provinces.length)} provinsi disebut berita`}
            >
              <g transform={`scale(${width ? scale : 1})`}>
                <path d={NEIGHBOUR_PATH} fill="var(--line)" opacity={0.5} aria-hidden />
                {PROVINCE_SHAPES.map((s) => {
                  const st = stats.get(s.key);
                  const n = st?.articles ?? 0;
                  const active = hover?.key === s.key || open === s.key;
                  return (
                    <path
                      key={s.key}
                      d={s.d}
                      fill={seqFill(bandOf(n, edges), edges.length)}
                      stroke={active ? "var(--fg)" : "var(--surface)"}
                      strokeWidth={(active ? 1.6 : 0.6) / (width ? scale : 1)}
                      vectorEffect="non-scaling-stroke"
                      tabIndex={n ? 0 : -1}
                      role={n ? "button" : undefined}
                      aria-label={n ? `${s.name}: ${fmtNumber(n)} berita, ${netText(st!)}` : undefined}
                      className={cn("outline-none", n && "cursor-pointer")}
                      onMouseMove={(e) => pointAt(e, s.key)}
                      onFocus={() => n && focusAt(s.key)}
                      onBlur={() => setHover(null)}
                      onClick={() => n && setOpen(s.key)}
                      onKeyDown={(e) => n && onKey(e, s.key)}
                    />
                  );
                })}
              </g>
              {markers.map((m, i) => {
                const s = PROVINCE_SHAPES.find((q) => q.key === top[i].key)!;
                const ox = s.cx * scale;
                const oy = s.cy * scale;
                const moved = Math.hypot(m.cx - ox, m.cy - oy) > MARKER_R;
                return (
                  <g key={top[i].key} aria-hidden className="pointer-events-none">
                    {moved && <line x1={ox} y1={oy} x2={m.cx} y2={m.cy} stroke="var(--fg-subtle)" strokeWidth={1} />}
                    {moved && <circle cx={ox} cy={oy} r={2.5} fill="var(--fg)" />}
                    <circle cx={m.cx} cy={m.cy} r={MARKER_R} fill="var(--surface-2)" stroke="var(--accent)" strokeWidth={1.5} />
                    <text x={m.cx} y={m.cy} dy="0.35em" textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--fg)" style={{ fontFamily: "var(--font-mono)" }}>
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
            {tip && hover && (
              <div
                role="tooltip"
                className="pointer-events-none absolute z-50 w-max max-w-64 rounded-[var(--radius-sm)] border border-line bg-surface-2 px-3 py-2 text-sm shadow-2"
                style={{
                  left: Math.min(hover.x + 14, Math.max(0, (width || 0) - 220)),
                  top: hover.y + 14,
                }}
              >
                <p className="font-display font-extrabold text-fg">{NAME.get(tip.key)}</p>
                <p className="text-fg-muted">
                  <span className="num font-semibold text-fg">{fmtNumber(tip.articles)}</span> berita ·{" "}
                  <span className={netTone(tip.net)}>{netText(tip)}</span>
                </p>
                {tip.issues[0] && (
                  <p className="text-fg-subtle">
                    isu terbanyak: {tip.issues[0].label} (<span className="num">{fmtNumber(tip.issues[0].articles)}</span>)
                  </p>
                )}
                <p className="mt-1 text-xs text-fg-subtle">Klik untuk detail</p>
              </div>
            )}
          </div>
          <figcaption className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="label-caps">Berita per provinsi</span>
            <Legend edges={edges} />
          </figcaption>
        </figure>

        <section aria-labelledby="disorot-h" className="min-w-0">
          <h3 id="disorot-h" className="label-caps mb-3">
            Provinsi paling disorot
          </h3>
          {top.length === 0 ? (
            <EmptyState className="py-6 md:py-6" description="Belum ada berita yang menyebut provinsi pada layer ini." />
          ) : (
            <>
            <ol className="space-y-0.5">
              {top.map((p, i) => (
                <li key={p.key}>
                  <button
                    type="button"
                    onClick={() => setOpen(p.key)}
                    className="relative flex min-h-10 w-full items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] px-2.5 text-left text-sm transition-colors duration-[var(--dur-fast)] hover:bg-sunken"
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-1 left-0 rounded-[var(--radius-sm)] opacity-[0.14] dark:opacity-25"
                      style={{ width: `${(p.articles / top[0].articles) * 100}%`, background: "var(--seq-5)" }}
                    />
                    <span className="num relative w-4 shrink-0 text-xs font-bold text-fg-subtle">{i + 1}</span>
                    <span className="relative min-w-0 flex-1 truncate font-semibold text-fg">{NAME.get(p.key)}</span>
                    {p.labelled > 0 && (
                      <span className={cn("num relative shrink-0 text-xs", netTone(p.net))}>
                        {p.net === null ? "n<10" : `net ${fmtSigned(p.net, { digits: 0 })}`}
                      </span>
                    )}
                    <span className="num relative w-8 shrink-0 text-right font-semibold text-fg">{fmtNumber(p.articles)}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-xs text-fg-subtle">
              {layer.provinces.some((p) => p.labelled > 0)
                ? "Net sentimen dari berita berlabel; n<10 = sampel di bawah 10, tidak disimpulkan."
                : "Belum ada berita berlabel sentimen di jendela ini; net belum bisa dihitung."}
            </p>
            </>
          )}
        </section>
      </div>

      {sel && (
        <Drawer
          onClose={() => setOpen(null)}
          eyebrow={`Provinsi · ${layer.label}`}
          title={NAME.get(sel.key)}
        >
          <ProvinceDetail p={sel} headlines={want ? (fetched[want] ?? null) : sel.headlines} issueHrefs={issueHrefs} />
        </Drawer>
      )}
    </div>
  );
}

function Legend({ edges }: { edges: readonly number[] }) {
  const items = [
    { label: "0", band: 0 },
    ...edges.map((e, i) => {
      const next = edges[i + 1];
      return { label: next === undefined ? `≥ ${fmtNumber(e)}` : next - 1 === e ? fmtNumber(e) : `${fmtNumber(e)}–${fmtNumber(next - 1)}`, band: i + 1 };
    }),
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Legenda jumlah berita">
      {items.map((it) => (
        <li key={it.band} className="flex items-center gap-1.5 text-xs text-fg-muted">
          <span aria-hidden className="size-3 rounded-[var(--radius-sm)] border border-line" style={{ background: seqFill(it.band, edges.length) }} />
          <span className="num">{it.label}</span>
        </li>
      ))}
    </ul>
  );
}

const PARTS = [
  { key: "positif", label: "Positif", fill: "var(--positive)" },
  { key: "netral", label: "Netral", fill: "var(--neutral-mark)" },
  { key: "negatif", label: "Negatif", fill: "var(--negative)" },
] as const;

/** `headlines` null = still loading (OLR build). */
function ProvinceDetail({ p, headlines, issueHrefs }: { p: ProvinceStat; headlines: GeoHeadline[] | null; issueHrefs: Record<string, string> }) {
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-3 gap-3">
        {[
          ["Berita", fmtNumber(p.articles), "text-fg"],
          ["Berlabel", fmtNumber(p.labelled), "text-fg"],
          ["Net sentimen", p.net === null ? "—" : fmtSigned(p.net, { digits: 0 }), netTone(p.net)],
        ].map(([k, v, tone]) => (
          <div key={k} className="rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2.5">
            <dt className="text-xs font-semibold text-fg-muted">{k}</dt>
            <dd className={cn("num text-xl font-bold", tone)}>{v}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="prov-sent">
        <h3 id="prov-sent" className="label-caps mb-2">
          Sentimen berita berlabel
        </h3>
        {p.labelled === 0 ? (
          <p className="text-sm text-fg-subtle">Belum ada berita berlabel sentimen.</p>
        ) : (
          <>
            {p.net === null && <p className="mb-2 text-sm text-fg-muted">Sampel {fmtNumber(p.labelled)} (&lt;10), tidak disimpulkan.</p>}
            <div
              role="img"
              aria-label={PARTS.map((s) => `${s.label} ${p[s.key]}`).join(", ")}
              className="flex h-3 overflow-hidden rounded-full bg-sunken"
            >
              {PARTS.map((s) => (
                <span key={s.key} className="h-full" style={{ width: `${(p[s.key] / p.labelled) * 100}%`, background: s.fill }} />
              ))}
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-fg-muted">
              {PARTS.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: s.fill }} />
                  {s.label} <span className="num font-semibold text-fg">{fmtNumber(p[s.key])}</span>
                </span>
              ))}
            </p>
            {p.interim && <InterimSentimentNote className="mt-3" />}
          </>
        )}
      </section>

      <section aria-labelledby="prov-isu">
        <h3 id="prov-isu" className="label-caps mb-2">
          Isu terpantau di provinsi ini
        </h3>
        {p.issues.length === 0 ? (
          <p className="text-sm text-fg-subtle">Berita provinsi ini belum terkait isu terpantau.</p>
        ) : (
          <ul className="divide-y divide-line">
            {p.issues.map((i) => (
              <li key={i.key} className="flex items-center justify-between gap-3 py-2">
                {issueHrefs[i.key] ? (
                  <Link href={issueHrefs[i.key]} className="min-h-10 content-center font-semibold text-fg hover:text-accent-fg">
                    {i.label}
                  </Link>
                ) : (
                  <span className="font-semibold text-fg">{i.label}</span>
                )}
                <span className="num text-sm text-fg-muted">{fmtNumber(i.articles)} berita</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="prov-berita">
        <h3 id="prov-berita" className="label-caps mb-2">
          Berita terbaru
        </h3>
        {headlines === null && <p className="text-sm text-fg-subtle">Memuat berita…</p>}
        <ul className="divide-y divide-line">
          {headlines?.map((h) => {
            const href = safeUrl(h.url);
            return (
            <li key={h.id} className="py-2.5">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex items-start gap-1.5 font-semibold text-fg hover:text-accent-fg"
                >
                  <span>{h.title}</span>
                  <ExternalLink aria-hidden className="mt-1 size-3.5 shrink-0 text-fg-subtle group-hover:text-accent-fg" />
                </a>
              ) : (
                <span className="font-semibold text-fg">{h.title}</span>
              )}
              <p className="meta mt-0.5">
                {[h.outlet, h.publishedAt && fmtDateTime(h.publishedAt)].filter(Boolean).join(" · ")}
              </p>
            </li>
            );
          })}
        </ul>
      </section>
      <p className="meta">Sumber: berita pipeline yang menyebut provinsi, ibu kota atau kota besarnya.</p>
    </div>
  );
}
