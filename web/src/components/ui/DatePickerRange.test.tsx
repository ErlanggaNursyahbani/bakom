// @vitest-environment jsdom
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { RangeState } from "@/lib/range";
import { DatePicker, type DayKind } from "./DatePicker";

const LATEST = "2026-10-22";
const DAYS = new Map<string, DayKind>([
  ["2026-10-15", "auto"],
  ["2026-10-20", "complete"],
  ["2026-10-21", "auto"],
  [LATEST, "auto"],
]);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  window.matchMedia ??= () => ({ matches: false }) as MediaQueryList;
});
afterEach(cleanup);

function open(value: RangeState) {
  const onChange = vi.fn();
  render(
    <DatePicker open onClose={() => {}} days={DAYS} value={value} latest={LATEST} onChange={onChange} anchorRef={createRef()} />,
  );
  return onChange;
}
// Test-only: n is a day number.
// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
const day = (n: number) => screen.getByRole("gridcell", { name: new RegExp(`^\\S+, ${n} Oktober 2026`) });

describe("DatePicker presets and ranges", () => {
  it("a preset ends at the selected day", () => {
    const onChange = open({ mode: "day", date: "2026-10-21" });
    fireEvent.click(screen.getByRole("button", { name: "7 hari" }));
    expect(onChange).toHaveBeenCalledWith({ mode: "range", from: "2026-10-15", to: "2026-10-21", preset: "7d" });
  });

  it("Hari ini goes back to the latest edition", () => {
    const onChange = open({ mode: "range", from: "2026-10-16", to: LATEST, preset: "7d" });
    expect(screen.getByRole("button", { name: "7 hari" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Hari ini" }));
    expect(onChange).toHaveBeenCalledWith({ mode: "day", date: LATEST });
  });

  it("single days are edition days only", () => {
    const onChange = open({ mode: "day", date: LATEST });
    fireEvent.click(day(17));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(day(20));
    expect(onChange).toHaveBeenCalledWith({ mode: "day", date: "2026-10-20" });
  });

  it("names each day's edition kind and lists both in the legend", () => {
    open({ mode: "day", date: LATEST });
    expect(day(20)).toHaveAccessibleName(/edisi lengkap, 3 PDF terbit dan semua sumber masuk/);
    expect(day(21)).toHaveAccessibleName(/edisi otomatis, PDF atau sumber belum lengkap/);
    expect(screen.getByText("· 3 PDF terbit, semua sumber")).toBeInTheDocument();
    expect(screen.getByText("· PDF atau sumber belum lengkap")).toBeInTheDocument();
  });

  it("Rentang picks two ends in any order, across days without an edition", () => {
    const onChange = open({ mode: "day", date: LATEST });
    fireEvent.click(screen.getByRole("button", { name: "Rentang" }));
    fireEvent.click(day(21));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.mouseEnter(day(17));
    expect(day(19)).toHaveAttribute("aria-selected", "true");
    fireEvent.click(day(17));
    expect(onChange).toHaveBeenCalledWith({ mode: "range", from: "2026-10-17", to: "2026-10-21" });
  });

  it("days after the latest edition can't end a range", () => {
    const onChange = open({ mode: "range", from: "2026-10-16", to: "2026-10-18" });
    expect(screen.getByRole("button", { name: "Rentang" })).toHaveAttribute("aria-pressed", "true");
    expect(day(23)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(day(23));
    expect(onChange).not.toHaveBeenCalled();
  });
});
