// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IssueSeries } from "@/lib/queries/range";
import { GapSparkline } from "@/components/issues/GapSparkline";
import { ArticleBars } from "./ArticleBars";
import { VmHeatmap } from "./VmHeatmap";

const DAYS = ["2026-10-16", "2026-10-17", "2026-10-18"];

const karhutla: IssueSeries = {
  key: "karhutla",
  label: "Karhutla",
  points: [
    { date: "2026-10-16", vm: 80, tier: "red" },
    { date: "2026-10-18", vm: 40, tier: "grey" },
  ],
  latest: { date: "2026-10-18", vm: 40, tier: "grey", level: null },
  avgVm: 60,
  peak: { vm: 80, date: "2026-10-16" },
  daysTinggi: 1,
  delta: -40,
};

describe("VmHeatmap", () => {
  const mbg: IssueSeries = {
    ...karhutla,
    key: "mbg",
    label: "MBG",
    points: [{ date: "2026-10-18", vm: 70, tier: "gold" }],
    latest: { date: "2026-10-18", vm: 70, tier: "gold", level: null },
  };

  it("prints each value with its move, marks missing days as no data, and sorts by the latest VM", () => {
    render(<VmHeatmap series={[karhutla, mbg]} days={DAYS} cfg={{ tierGoldMin: 55, tierRedMin: 72 }} hrefFor={(k) => `/isu/${k}?r=3d`} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getByRole("link").textContent)).toEqual(["MBG", "Karhutla"]);
    const cells = within(rows[1]).getAllByRole("cell");
    expect(cells).toHaveLength(3);
    expect(cells[0].getAttribute("style")).toContain("var(--seq-5)");
    expect(cells[0].getAttribute("style")).toContain("--ink: #ffffff");
    expect(cells[0].querySelector(".sr-only")?.textContent).toBe("VM 80,0");
    expect(cells[0].querySelector("[aria-hidden] .num")?.textContent).toBe("80,0");
    expect(cells[1].getAttribute("style")).toBeNull();
    expect(cells[1].textContent).toBe("tidak ada data");
    expect(cells[2].getAttribute("style")).toContain("background: var(--seq-3)");
    expect(cells[2].querySelector(".sr-only")?.textContent).toBe("VM 40,0, turun 40,0");
    expect(cells[2].querySelector("[aria-hidden]")?.textContent).toBe("40,0▼");
    expect(cells[2].getAttribute("title")).toBe("Karhutla · 18 Okt: VM 40,0, turun 40,0");
    expect(within(rows[1]).getByRole("link", { name: "Karhutla" }).getAttribute("href")).toBe("/isu/karhutla?r=3d");
  });
});

describe("ArticleBars", () => {
  it("draws a bar per day with articles and a no-data stub for the others", () => {
    render(<ArticleBars perDay={[{ date: "2026-10-16", articles: 1200 }, { date: "2026-10-18", articles: 300 }]} days={DAYS} />);
    const items = within(screen.getByRole("list", { name: "Jumlah berita per hari" })).getAllByRole("listitem");
    expect(items.map((li) => li.querySelector(".sr-only")?.textContent)).toEqual([
      "16 Okt: 1.200 berita",
      "17 Okt: tidak ada data",
      "18 Okt: 300 berita",
    ]);
  });
});

describe("GapSparkline", () => {
  it("breaks the line at gaps and dots lone days", () => {
    const { container } = render(<GapSparkline values={[50, 60, null, 70]} label="Tren" />);
    expect(container.querySelectorAll("path")).toHaveLength(1);
    // The lone last day is a dot (it is also the last point).
    expect(container.querySelectorAll("circle")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Tren" })).toBeTruthy();
  });

  it("draws nothing but the baseline without data", () => {
    const { container } = render(<GapSparkline values={[null, null]} label="Kosong" />);
    expect(container.querySelectorAll("path, circle")).toHaveLength(0);
  });
});
