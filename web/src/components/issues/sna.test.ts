import { describe, expect, it } from "vitest";
import { SNA_HEADER, labelBox, layoutEgo, layoutSna, overlaps, radiusOf, truncate, type SnaEdge, type SnaNode } from "./sna";

const stances = ["kontra", "netral", "pro"] as const;
const nodes: SnaNode[] = [
  ...Array.from({ length: 30 }, (_, i): SnaNode => ({
    id: `a${i}`,
    label: `Aktor nomor ${i} dengan nama panjang`,
    kind: "actor",
    stance: stances[i % 3],
    size: (i * 7) % 40,
  })),
  ...Array.from({ length: 5 }, (_, i): SnaNode => ({ id: `i${i}`, label: `Isu ${i}`, kind: "issue", size: 20 + i })),
];
const edges: SnaEdge[] = nodes.filter((n) => n.kind === "actor").map((n, i) => ({ source: n.id, target: `i${i % 5}`, weight: 1 + (i % 4) }));
const W = 1000;
const H = 560;

describe("layoutSna", () => {
  const placed = layoutSna(nodes, edges, W, H);

  it("is deterministic", () => {
    expect(layoutSna(nodes, edges, W, H)).toEqual(placed);
  });
  it("keeps every node inside the canvas", () => {
    for (const n of placed) {
      expect(n.x - n.r).toBeGreaterThanOrEqual(0);
      expect(n.x + n.r).toBeLessThanOrEqual(W);
      expect(n.y - n.r).toBeGreaterThanOrEqual(0);
      expect(n.y + n.r).toBeLessThanOrEqual(H);
    }
  });
  it("pulls KONTRA actors left of PRO actors on average", () => {
    const avg = (s: string) => {
      const xs = placed.filter((n) => n.stance === s).map((n) => n.x);
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    expect(avg("kontra")).toBeLessThan(avg("netral"));
    expect(avg("netral")).toBeLessThan(avg("pro"));
  });
  it("never overlaps two labels, or a label with another node, and keeps labels on the canvas below the headings", () => {
    const labels = placed.flatMap((n) => (n.labelAt ? [{ id: n.id, box: labelBox(n.labelAt) }] : []));
    expect(labels.length).toBeGreaterThan(10);
    for (const [i, a] of labels.entries()) {
      expect(a.box.x1).toBeGreaterThanOrEqual(0);
      expect(a.box.x2).toBeLessThanOrEqual(W);
      expect(a.box.y1).toBeGreaterThanOrEqual(SNA_HEADER);
      for (const b of labels.slice(i + 1)) expect(overlaps(a.box, b.box)).toBe(false);
      for (const n of placed) {
        if (n.id === a.id) continue;
        expect(overlaps(a.box, { x1: n.x - n.r, y1: n.y - n.r, x2: n.x + n.r, y2: n.y + n.r })).toBe(false);
      }
    }
  });
});

describe("helpers", () => {
  it("scales radius by the square root of size", () => {
    expect(radiusOf(0, 100)).toBe(6);
    expect(radiusOf(100, 100)).toBe(22);
    expect(radiusOf(25, 100)).toBe(14);
    expect(radiusOf(5, 0)).toBe(6);
  });
  it("truncates long labels with an ellipsis", () => {
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 4)).toBe("abc");
  });
  it("puts the ego centre in the middle and neighbours around it", () => {
    const ego = layoutEgo(nodes[0], nodes.slice(30), 520, 300);
    expect(ego[0]).toMatchObject({ x: 260, y: 150 });
    expect(ego).toHaveLength(6);
    expect(new Set(ego.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`)).size).toBe(6);
  });
});
