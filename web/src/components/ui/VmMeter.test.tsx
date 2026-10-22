// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_VIRAL_CONFIG } from "@/lib/viral";
import { VmMeter, meterParts } from "./VmMeter";

afterEach(cleanup);

describe("meterParts (tier mapping)", () => {
  it.each([
    [0, "grey", "var(--neutral-mark)"],
    [55, "grey", "var(--neutral-mark)"],
    [55.1, "gold", "var(--chart-2)"],
    [72, "gold", "var(--chart-2)"],
    [72.1, "red", "var(--negative)"],
    [100, "red", "var(--negative)"],
  ])("VM %s is %s", (vm, tier, fill) => {
    expect(meterParts(vm)).toMatchObject({ pct: vm, tier, fill, ticks: [55, 72] });
  });

  it("follows the configured thresholds and clamps the fill", () => {
    const cfg = { ...DEFAULT_VIRAL_CONFIG, tierGoldMin: 40, tierRedMin: 60 };
    expect(meterParts(50, cfg)).toMatchObject({ tier: "gold", ticks: [40, 60] });
    expect(meterParts(130, cfg)?.pct).toBe(100);
  });

  it("returns null without a VM", () => {
    expect(meterParts(null)).toBeNull();
    expect(meterParts(undefined)).toBeNull();
  });
});

describe("VmMeter", () => {
  it("exposes the value and tier to assistive tech and in text", () => {
    render(<VmMeter vm={74.4} />);
    const meter = screen.getByRole("meter");
    expect(meter.getAttribute("aria-valuenow")).toBe("74.4");
    expect(meter.getAttribute("aria-valuetext")).toBe("Viral Meter 74, Tinggi");
    expect(meter.textContent).toContain("Tinggi");
  });

  it("shows a dash without a VM", () => {
    render(<VmMeter vm={null} />);
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.getByText("VM —")).toBeTruthy();
  });
});
