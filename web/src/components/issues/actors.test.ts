import { describe, expect, it } from "vitest";
import type { Alignment } from "@/components/people/model";
import { classifyActors, countStances, filterActors, stanceByCluster, stanceOf } from "./actors";

function st(name: string, alignment: Alignment, extra: Partial<{ slug: string; date: string; cluster: string; trigger: boolean; position: string }> = {}) {
  return {
    officialSlug: extra.slug ?? null,
    officialName: extra.slug ? name : null,
    speakerName: name,
    speakerPosition: extra.position ?? null,
    institutionAbbr: null,
    alignment,
    isTrigger: extra.trigger ?? false,
    cluster: extra.cluster ?? null,
    date: extra.date ?? null,
  };
}

describe("stanceOf", () => {
  it("picks the group with strictly the most statements", () => {
    expect(stanceOf({ kontra: 2, netral: 1, pro: 1 })).toBe("kontra");
    expect(stanceOf({ kontra: 0, netral: 1, pro: 3 })).toBe("pro");
    expect(stanceOf({ kontra: 0, netral: 2, pro: 1 })).toBe("netral");
  });

  it("counts a tie as netral/campuran", () => {
    expect(stanceOf({ kontra: 1, netral: 0, pro: 1 })).toBe("netral");
    expect(stanceOf({ kontra: 0, netral: 1, pro: 1 })).toBe("netral");
  });
});

describe("classifyActors", () => {
  it("maps sejalan to pro, menekan to kontra, perlu diselaraskan and netral to netral", () => {
    const actors = classifyActors([
      st("A", "sejalan"),
      st("B", "menekan"),
      st("C", "perlu_diselaraskan"),
      st("D", "netral"),
    ]);
    expect(Object.fromEntries(actors.map((a) => [a.name, a.stance]))).toEqual({ A: "pro", B: "kontra", C: "netral", D: "netral" });
  });

  it("groups by official slug, else by speaker name (case-insensitive)", () => {
    const actors = classifyActors([
      st("Menteri X", "sejalan", { slug: "menteri-x", cluster: "k1", date: "2026-10-18", position: "Lama" }),
      st("Menteri X", "sejalan", { slug: "menteri-x", cluster: "k2", date: "2026-10-19", position: "Baru", trigger: true }),
      st("menteri x", "menekan", { cluster: "k2" }),
      st("Menteri X", "menekan"),
    ]);
    expect(actors).toHaveLength(2);
    const official = actors.find((a) => a.officialSlug === "menteri-x")!;
    expect(official).toMatchObject({ total: 2, stance: "pro", position: "Baru", latestDate: "2026-10-19", triggers: 1 });
    expect(official.clusters.sort()).toEqual(["k1", "k2"]);
    expect(actors.find((a) => a.officialSlug === null)).toMatchObject({ total: 2, stance: "kontra" });
  });

  it("sorts kontra, netral, pro, then by statement count", () => {
    const actors = classifyActors([st("P", "sejalan"), st("N", "netral"), st("K", "menekan"), st("P2", "sejalan"), st("P2", "sejalan")]);
    expect(actors.map((a) => a.name)).toEqual(["K", "N", "P2", "P"]);
    expect(countStances(actors)).toEqual({ kontra: 1, netral: 1, pro: 2 });
  });

  it("filters by stance and by cluster", () => {
    const actors = classifyActors([st("A", "sejalan", { cluster: "k1" }), st("B", "menekan", { cluster: "k2" })]);
    expect(filterActors(actors, { stance: "pro", cluster: null }).map((a) => a.name)).toEqual(["A"]);
    expect(filterActors(actors, { stance: null, cluster: "k2" }).map((a) => a.name)).toEqual(["B"]);
    expect(filterActors(actors, { stance: "pro", cluster: "k2" })).toEqual([]);
  });
});

describe("stanceByCluster", () => {
  it("counts statements per cluster, largest first, skipping unclustered", () => {
    const out = stanceByCluster([
      { cluster: "status-karhutla", alignment: "sejalan" },
      { cluster: "status-karhutla", alignment: "menekan" },
      { cluster: "penegakan-hukum", alignment: "perlu_diselaraskan" },
      { cluster: null, alignment: "menekan" },
    ]);
    expect(out).toEqual([
      { cluster: "status-karhutla", label: "Status karhutla", counts: { kontra: 1, netral: 0, pro: 1 }, total: 2 },
      { cluster: "penegakan-hukum", label: "Penegakan hukum", counts: { kontra: 0, netral: 1, pro: 0 }, total: 1 },
    ]);
  });
});
