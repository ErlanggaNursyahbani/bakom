// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sparkline } from "./Sparkline";

describe("Sparkline", () => {
  it("skips null and missing points instead of drawing NaN", () => {
    const values = [10, undefined as unknown as number, null, 20, Number.NaN];
    const { container } = render(<Sparkline values={values} label="VM" />);
    expect(container.querySelector("path")?.getAttribute("d")).not.toContain("NaN");
    expect(container.querySelector("circle")?.getAttribute("cy")).not.toBe("NaN");
  });
});
