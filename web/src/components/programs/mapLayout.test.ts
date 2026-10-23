import { describe, expect, it } from "vitest";
import { mapDomain, overlaps, placeLabels, spreadBubbles, ticks, type Box } from "./mapLayout";

const PLOT: Box = { x1: 0, y1: 0, x2: 1000, y2: 500 };

describe("mapDomain", () => {
  it("keeps the old ±50 / VM 25–95 frame when the data fits", () => {
    expect(mapDomain([{ x: -42, y: 66 }, { x: 44, y: 72 }], 55)).toEqual({ x: [-50, 50], y: [25, 95] });
  });

  it("widens symmetrically past ±50 and down to the lowest VM", () => {
    expect(mapDomain([{ x: 93, y: 17.7 }, { x: -10, y: 60 }], 55)).toEqual({ x: [-100, 100], y: [10, 95] });
    expect(mapDomain([{ x: -52, y: 70 }], 55).x).toEqual([-60, 60]);
  });

  it("always keeps the watch line inside", () => {
    expect(mapDomain([{ x: 0, y: 60 }], 20).y[0]).toBe(10);
    expect(mapDomain([{ x: 0, y: 60 }], 92).y[1]).toBe(100);
  });
});

describe("ticks", () => {
  it("lists the multiples of the step inside the range", () => {
    expect(ticks(-50, 50, 25)).toEqual([-50, -25, 0, 25, 50]);
    expect(ticks(25, 95, 10)).toEqual([30, 40, 50, 60, 70, 80, 90]);
  });
});

describe("placeLabels", () => {
  it("puts a lone label to the right of its mark, without a leader", () => {
    const [s] = placeLabels([{ cx: 500, cy: 250, r: 8 }], [60], [], PLOT);
    expect(s.anchor).toBe("start");
    expect(s.x).toBe(513);
    expect(s.leader).toBeNull();
  });

  it("flips to the left at the right edge", () => {
    const [s] = placeLabels([{ cx: 980, cy: 250, r: 8 }], [80], [], PLOT);
    expect(s.anchor).toBe("end");
  });

  it("keeps labels of crowded marks apart", () => {
    const marks = [0, 1, 2, 3].map((i) => ({ cx: 500 + i * 6, cy: 250 + i * 4, r: 8 }));
    const spots = placeLabels(marks, [90, 90, 90, 90], [], PLOT);
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) expect(overlaps(spots[i].box, spots[j].box)).toBe(false);
  });

  it("avoids blocked captions", () => {
    const blocked = [{ x1: 505, y1: 230, x2: 700, y2: 270 }];
    const [s] = placeLabels([{ cx: 500, cy: 250, r: 8 }], [60], blocked, PLOT);
    expect(overlaps(s.box, blocked[0])).toBe(false);
  });
});

describe("spreadBubbles", () => {
  it("pushes overlapping bubbles apart without changing the input", () => {
    const input = [
      { cx: 100, cy: 100, r: 12 },
      { cx: 102, cy: 100, r: 12 },
    ];
    const out = spreadBubbles(input, PLOT);
    expect(Math.hypot(out[1].cx - out[0].cx, out[1].cy - out[0].cy)).toBeGreaterThanOrEqual(25.9);
    expect(input[1].cx).toBe(102);
  });

  it("keeps bubbles inside the plot", () => {
    const [b] = spreadBubbles([{ cx: -5, cy: 600, r: 12 }], PLOT);
    expect(b).toEqual({ cx: 12, cy: 488, r: 12 });
  });
});
