import { describe, expect, it } from "vitest";
import type { ActorEntry } from "./actorDb";
import { SNA_LIMIT, snaGraph } from "./ActorNetwork";

const actor = (i: number, stance: ActorEntry["stance"], mentions: number): ActorEntry => ({
  key: `a${i}`,
  name: `A${i}`,
  kind: "pejabat",
  role: "",
  slug: null,
  institution: null,
  stance,
  counts: { kontra: 0, netral: 0, pro: 0 },
  statements: 0,
  mentions,
  issues: [{ key: "mbg", label: "MBG", statements: 0, articles: 1 }],
  risk: null,
});

describe("snaGraph", () => {
  // 60 NETRAL actors with many mentions, 5 KONTRA with few.
  const actors = [...Array.from({ length: 60 }, (_, i) => actor(i, "netral", 100 - i)), ...Array.from({ length: 5 }, (_, i) => actor(100 + i, "kontra", 1))];

  it("keeps every stance on the map and caps the actor count", () => {
    const g = snaGraph(actors, null);
    expect(g.shown).toHaveLength(SNA_LIMIT);
    expect(g.shown.filter((a) => a.stance === "kontra")).toHaveLength(5);
    expect(g.nodes.filter((n) => n.kind === "issue")).toHaveLength(1);
    expect(g.edges).toHaveLength(SNA_LIMIT);
  });
  it("always includes the profiled actor", () => {
    expect(snaGraph(actors, "a59").shown.some((a) => a.key === "a59")).toBe(true);
  });

  it("adds curated K/L topics and K/L pairs among shown actors, each edge type scaled to 0–1", () => {
    const g = snaGraph(actors.slice(0, 3), null, [
      { source: "a0", kind: "topik", target: "Pemadaman", weight: 20 },
      { source: "a1", kind: "topik", target: "Pemadaman", weight: 10 },
      { source: "a0", kind: "instansi", target: "a1", weight: 200 },
      { source: "a0", kind: "instansi", target: "zz", weight: 50 }, // not on the map: dropped
    ]);
    expect(g.nodes.filter((n) => n.kind === "topic").map((n) => n.id)).toEqual(["topik:Pemadaman"]);
    const kt = g.edges.filter((e) => e.target === "topik:Pemadaman");
    expect(kt.map((e) => e.weight)).toEqual([1, 0.5]);
    expect(g.edges.filter((e) => e.target === "a1")).toEqual([{ source: "a0", target: "a1", weight: 1 }]);
    expect(g.edges.some((e) => e.target === "zz")).toBe(false);
  });
});
