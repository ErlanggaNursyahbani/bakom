// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

describe("<Markdown>", () => {
  it("never creates elements from raw HTML", () => {
    const { container } = render(<Markdown source={'<img src=x onerror="alert(1)"><script>alert(1)</script>\n\n[x](javascript:alert(1))'} />);
    expect(container.querySelector("img, script")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("renders brief markdown structure", () => {
    const { container } = render(
      <Markdown source={"### Arahan\n1. **Pagi** — pesan _Presiden_\n\n| Isu | Porsi |\n|---|---|\n| MBG | 8,0% |\n\n[BPS](https://bps.go.id)"} />,
    );
    expect(container.querySelector("h3")?.textContent).toBe("Arahan");
    expect(container.querySelector("ol li strong")?.textContent).toBe("Pagi");
    expect(container.querySelector("td.num")?.textContent).toBe("8,0%");
    const a = container.querySelector("a");
    expect(a?.getAttribute("href")).toBe("https://bps.go.id");
    expect(a?.getAttribute("rel")).toContain("noopener");
  });

  it("shows an empty hint for empty sections", () => {
    const { container } = render(<Markdown source="" />);
    expect(container.textContent).toBe("Bagian ini masih kosong.");
  });
});
