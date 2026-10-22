import { describe, expect, it } from "vitest";
import type { Alignment } from "./model";
import { groupByDay } from "./timeline";

const row = (date: string | null, alignment: Alignment, isNew = false) => ({ date, alignment, isNew });

describe("groupByDay", () => {
  it("groups by day in input order with per-day alignment counts and BARU count", () => {
    const g = groupByDay([
      row("2026-10-21", "sejalan", true),
      row("2026-10-21", "sejalan"),
      row("2026-10-21", "menekan", true),
      row("2026-10-20", "perlu_diselaraskan"),
      row(null, "netral"),
    ]);
    expect(g.map((d) => d.date)).toEqual(["2026-10-21", "2026-10-20", null]);
    expect(g[0].counts).toEqual({ sejalan: 2, perlu_diselaraskan: 0, menekan: 1, netral: 0, total: 3 });
    expect(g[0].fresh).toBe(2);
    expect(g[0].items).toHaveLength(3);
    expect(g[1].counts.perlu_diselaraskan).toBe(1);
    expect(g[1].fresh).toBe(0);
    expect(g[2].counts.netral).toBe(1);
  });

  it("returns no groups for no statements", () => {
    expect(groupByDay([])).toEqual([]);
  });
});
