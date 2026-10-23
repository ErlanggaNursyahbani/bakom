/**
 * Static, deterministic layout for the "Peta jaringan sosial (SNA)" on /isu and the ego network in a profile.
 * Pure (no DOM), unit-tested in sna.test.ts. Server-rendered as SVG, so the same input always draws the same map.
 */
import type { Stance } from "./actors";

export interface SnaNode {
  id: string;
  label: string;
  /** issue = our issues; topic = a curated K/L network topic (e.g. "Pemadaman OMC/dry ice"). */
  kind: "actor" | "issue" | "topic";
  /** Actors only. */
  stance?: Stance;
  /** Mentions (actors) or linked actors' weight (issues): drives the radius. */
  size: number;
}

export interface SnaEdge {
  source: string;
  target: string;
  weight: number;
}

export interface PlacedNode extends SnaNode {
  x: number;
  y: number;
  r: number;
  /** Null when no free spot was found (the name stays in the node's tooltip). */
  labelAt: { x: number; y: number; anchor: "start" | "middle" | "end"; text: string } | null;
}

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const LABEL_PX = 12;
const CHAR_W = 6.7; // Nunito 700 at 12px, a little generous
const LABEL_MAX = 24;
const R_MIN = 6;
const R_MAX = 22;

/** Radius by sqrt of size so area tracks volume. */
export function radiusOf(size: number, maxSize: number): number {
  return maxSize > 0 ? R_MIN + (R_MAX - R_MIN) * Math.sqrt(Math.max(0, size) / maxSize) : R_MIN;
}

export function truncate(s: string, max = LABEL_MAX): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function rng(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Stance columns: KONTRA left, NETRAL middle, PRO right; issues float to their actors. */
export const STANCE_X: Record<Stance, number> = { kontra: 0.2, netral: 0.5, pro: 0.8 };

const ITERATIONS = 280;
const PAD = 36;

/** Top band kept free for the KONTRA / NETRAL / PRO column headings. */
export const SNA_HEADER = 28;

export function layoutSna(nodes: readonly SnaNode[], edges: readonly SnaEdge[], w: number, h: number): PlacedNode[] {
  const rand = rng(nodes.map((n) => n.id).join("|"));
  const maxSize = Math.max(0, ...nodes.map((n) => n.size));
  const anchorX = (n: SnaNode) => (n.kind === "actor" ? STANCE_X[n.stance ?? "netral"] : 0.5) * w;
  const pts = nodes.map((n) => ({
    n,
    r: radiusOf(n.size, maxSize),
    x: anchorX(n) + (rand() - 0.5) * w * 0.2,
    y: h / 2 + (rand() - 0.5) * (h - 2 * PAD),
    vx: 0,
    vy: 0,
  }));
  const idx = new Map(pts.map((p, i) => [p.n.id, i]));
  const links = edges
    .map((e) => ({ s: idx.get(e.source), t: idx.get(e.target), w: e.weight }))
    .filter((l): l is { s: number; t: number; w: number } => l.s !== undefined && l.t !== undefined);
  const maxW = Math.max(1, ...links.map((l) => l.w));

  for (let it = 0; it < ITERATIONS; it++) {
    const cool = 1 - it / ITERATIONS;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const p = pts[i];
        const q = pts[j];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const d2 = dx * dx + dy * dy + 0.01;
        const d = Math.sqrt(d2);
        const min = p.r + q.r + 14;
        const f = 5200 / d2 + (d < min ? (min - d) * 0.6 : 0);
        p.vx += (dx / d) * f;
        p.vy += (dy / d) * f;
        q.vx -= (dx / d) * f;
        q.vy -= (dy / d) * f;
      }
    }
    for (const l of links) {
      const s = pts[l.s];
      const t = pts[l.t];
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const f = (d - 130) * 0.012 * (0.4 + l.w / maxW);
      s.vx += (dx / d) * f;
      s.vy += (dy / d) * f;
      t.vx -= (dx / d) * f;
      t.vy -= (dy / d) * f;
    }
    for (const p of pts) {
      p.vx += (anchorX(p.n) - p.x) * (p.n.kind === "actor" ? 0.02 : 0.004);
      p.vy += (h / 2 - p.y) * 0.004;
      p.x = Math.min(w - PAD - p.r, Math.max(PAD + p.r, p.x + p.vx * 0.5 * cool));
      p.y = Math.min(h - PAD - p.r, Math.max(PAD + p.r, p.y + p.vy * 0.5 * cool));
      p.vx *= 0.55;
      p.vy *= 0.55;
    }
  }
  return placeLabels(
    pts.map((p) => ({ ...p.n, x: p.x, y: p.y, r: p.r })),
    w,
    h,
    SNA_HEADER,
  );
}

export const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

export function labelBox(l: { x: number; y: number; anchor: "start" | "middle" | "end"; text: string }): Box {
  const width = l.text.length * CHAR_W;
  const x1 = l.anchor === "middle" ? l.x - width / 2 : l.anchor === "start" ? l.x : l.x - width;
  return { x1, y1: l.y - LABEL_PX + 2, x2: x1 + width, y2: l.y + 3 };
}

/**
 * Greedy label placement, biggest nodes first: below, above, right, left of the node, then further out. A label
 * that would cover another label or node, or leave the canvas, is dropped (its name stays in the tooltip).
 */
export function placeLabels(nodes: readonly Omit<PlacedNode, "labelAt">[], w: number, h: number, top = 2): PlacedNode[] {
  const obstacles: Box[] = nodes.map((n) => ({ x1: n.x - n.r, y1: n.y - n.r, x2: n.x + n.r, y2: n.y + n.r }));
  const placed = new Map<string, PlacedNode["labelAt"]>();
  const order = [...nodes].sort((a, b) => b.r - a.r || a.id.localeCompare(b.id));
  for (const n of order) {
    const text = truncate(n.label);
    const cands: NonNullable<PlacedNode["labelAt"]>[] = [
      { x: n.x, y: n.y + n.r + 14, anchor: "middle", text },
      { x: n.x, y: n.y - n.r - 5, anchor: "middle", text },
      { x: n.x + n.r + 5, y: n.y + 4, anchor: "start", text },
      { x: n.x - n.r - 5, y: n.y + 4, anchor: "end", text },
      { x: n.x, y: n.y + n.r + 28, anchor: "middle", text },
      { x: n.x, y: n.y - n.r - 19, anchor: "middle", text },
    ];
    const own = { x1: n.x - n.r, y1: n.y - n.r, x2: n.x + n.r, y2: n.y + n.r };
    const fit = cands.find((c) => {
      const b = labelBox(c);
      const inside = b.x1 >= 2 && b.x2 <= w - 2 && b.y1 >= top && b.y2 <= h - 2;
      return inside && !obstacles.some((o) => !sameBox(o, own) && overlaps(o, b));
    });
    if (fit) obstacles.push(labelBox(fit));
    placed.set(n.id, fit ?? null);
  }
  return nodes.map((n) => ({ ...n, labelAt: placed.get(n.id) ?? null }));
}

const sameBox = (a: Box, b: Box) => a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;

/** Ego network: the profiled actor in the centre, its neighbours on an ellipse (biggest first, from 12 o'clock). */
export function layoutEgo(centre: SnaNode, neighbours: readonly SnaNode[], w: number, h: number): PlacedNode[] {
  const maxSize = Math.max(centre.size, ...neighbours.map((n) => n.size));
  const ring = neighbours.map((n, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, neighbours.length);
    return { ...n, x: w / 2 + Math.cos(a) * w * 0.34, y: h / 2 + Math.sin(a) * h * 0.32, r: radiusOf(n.size, maxSize) };
  });
  return placeLabels([{ ...centre, x: w / 2, y: h / 2, r: R_MAX + 4 }, ...ring], w, h);
}
