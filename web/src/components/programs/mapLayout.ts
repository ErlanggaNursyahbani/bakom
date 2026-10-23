/**
 * Geometry for the "Peta prioritas: Viral Meter × net sentimen" (old COMINT v4.5, mod-ext36): domain, ticks,
 * label placement without collisions (desktop) and bubble spreading (phone). Pure; drawn by PriorityMap.tsx.
 */

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Domain {
  x: [number, number];
  y: [number, number];
}

/** Net axis: symmetric, at least ±50 (the old map), widened in steps of 10 so no point sits on the edge. */
export function mapDomain(points: readonly { x: number; y: number }[], threshold: number): Domain {
  const maxAbs = Math.max(0, ...points.map((p) => Math.abs(p.x)));
  const m = Math.min(100, Math.max(50, Math.ceil((maxAbs + 5) / 10) * 10));
  const ys = points.map((p) => p.y);
  // VM 25–95 like the old map, widened to the data and always keeping the threshold line inside.
  let lo = Math.min(25, Math.floor((Math.min(100, ...ys) - 5) / 10) * 10, threshold - 10);
  let hi = Math.max(95, Math.ceil((Math.max(0, ...ys) + 5) / 10) * 10, threshold + 10);
  lo = Math.max(0, lo);
  hi = Math.min(100, hi);
  return { x: [-m, m], y: [lo, hi] };
}

/** Multiples of `step` inside [min, max]. */
export function ticks(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

export interface Mark {
  cx: number;
  cy: number;
  r: number;
}

export interface LabelSpot {
  /** Text anchor point. */
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  box: Box;
  /** End of a leader line from the mark when the label sits away from it. */
  leader: { x: number; y: number } | null;
}

type Candidate = [dx: (r: number) => number, dy: (r: number) => number, anchor: LabelSpot["anchor"]];

/** Right, left, above, below, then the diagonals, then further out (needs a leader line). Order = preference. */
const CANDIDATES: Candidate[] = [
  [(r) => r + 5, () => 5, "start"],
  [(r) => -r - 5, () => 5, "end"],
  [() => 0, (r) => -r - 6, "middle"],
  [() => 0, (r) => r + 16, "middle"],
  [(r) => r + 5, () => -12, "start"],
  [(r) => r + 5, () => 22, "start"],
  [(r) => -r - 5, () => -12, "end"],
  [(r) => -r - 5, () => 22, "end"],
  [() => 0, (r) => -r - 24, "middle"],
  [() => 0, (r) => r + 34, "middle"],
  [(r) => r + 24, () => -26, "start"],
  [(r) => -r - 24, () => -26, "end"],
  [(r) => r + 24, () => 36, "start"],
  [(r) => -r - 24, () => 36, "end"],
];

/**
 * Greedy placement in mark order (most important first): each label takes the cheapest candidate, where cost =
 * preference + 12 per box it would cover (marks, fixed captions, earlier labels) + 30 when it leaves the plot.
 * `widths[i]` is label i's text width in px; `h` the line box height.
 */
export function placeLabels(
  marks: readonly Mark[],
  widths: readonly number[],
  blocked: readonly Box[],
  plot: Box,
  h = 16,
): LabelSpot[] {
  const taken: Box[] = [...marks.map((m) => ({ x1: m.cx - m.r, y1: m.cy - m.r, x2: m.cx + m.r, y2: m.cy + m.r })), ...blocked];
  return marks.map((m, i) => {
    const w = widths[i];
    const spot = (c: Candidate) => {
      const x = m.cx + c[0](m.r);
      const y = m.cy + c[1](m.r);
      const x1 = c[2] === "middle" ? x - w / 2 : c[2] === "start" ? x : x - w;
      return { x, y, anchor: c[2], box: { x1, y1: y - h + 4, x2: x1 + w, y2: y + 4 } };
    };
    let best = spot(CANDIDATES[0]);
    let bestCost = Infinity;
    let bestIdx = 0;
    CANDIDATES.forEach((c, k) => {
      const s = spot(c);
      const outside = s.box.x1 < plot.x1 + 2 || s.box.x2 > plot.x2 - 2 || s.box.y1 < plot.y1 + 2 || s.box.y2 > plot.y2 - 2;
      const cost = k * 0.6 + taken.filter((b) => overlaps(b, s.box)).length * 12 + (outside ? 30 : 0);
      if (cost < bestCost) [best, bestCost, bestIdx] = [s, cost, k];
    });
    taken.push(best.box);
    const far = bestIdx >= 8;
    const leader = far
      ? { x: Math.max(best.box.x1, Math.min(best.box.x2, m.cx)), y: best.y < m.cy ? best.box.y2 : best.box.y1 }
      : null;
    return { ...best, leader };
  });
}

/**
 * Phone version: numbered bubbles that overlap are pushed apart (a few relaxation passes, later marks move),
 * then kept inside the plot. Returns new marks; the input is not changed.
 */
export function spreadBubbles(marks: readonly Mark[], plot: Box, gap = 2, passes = 4): Mark[] {
  const out = marks.map((m) => ({ ...m }));
  for (let k = 0; k < passes; k++) {
    out.forEach((o, i) => {
      for (const q of out.slice(0, i)) {
        const dx = o.cx - q.cx;
        const dy = o.cy - q.cy;
        const d = Math.hypot(dx, dy);
        const need = o.r + q.r + gap;
        if (d < need) {
          const [ux, uy] = d > 0.1 ? [dx / d, dy / d] : [1, 0];
          o.cx += ux * (need - d);
          o.cy += uy * (need - d);
        }
      }
      o.cx = Math.max(plot.x1 + o.r, Math.min(plot.x2 - o.r, o.cx));
      o.cy = Math.max(plot.y1 + o.r, Math.min(plot.y2 - o.r, o.cy));
    });
  }
  return out;
}

/** Rough text width for 13px Nunito Sans 600 (labels); good enough for collision boxes. */
export const labelWidth = (text: string, px = 13) => text.length * px * 0.56 + 6;
