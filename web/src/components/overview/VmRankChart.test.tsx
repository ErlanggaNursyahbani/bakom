// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { toIssueRow, type IssueSnapshotRecord } from "@/components/issues/model";
import { VmRankChart } from "./VmRankChart";

function r(key: string, vm: number | null, tier: IssueSnapshotRecord["tier"], prev: number | null = null) {
  return toIssueRow({
    key,
    name: key,
    shortName: null,
    kind: "issue",
    responsibleKl: [],
    vm,
    vmPrev: prev,
    prevEditionVm: null,
    tier,
    level: null,
    kontraPct: null,
    proPct: null,
    onlineShare: null,
    socialShare: null,
    trigger: null,
    summary: null,
    rank: null,
    provenance: null,
  });
}

const cfg = { tierGoldMin: 55, tierRedMin: 72 };

describe("VmRankChart", () => {
  it("ranks by VM, skips missing VM, links each row and formats id-ID", () => {
    render(<VmRankChart rows={[r("b", 66.3, "gold"), r("a", 91.9, "red"), r("x", null, null)]} cfg={cfg} hrefFor={(x) => `/isu/${x.key}`} />);
    const list = screen.getByRole("list", { name: "Peringkat Viral Meter" });
    const links = within(list).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/isu/a", "/isu/b"]);
    expect(links[0]).toHaveAccessibleName("a 91,9");
    expect(links[0]).toHaveAccessibleDescription("a: VM 91,9, tier Tinggi");
    expect(within(list).getByText("66,3")).toBeInTheDocument();
  });

  it("shows the previous-VM legend only when some row has a previous VM", () => {
    const { rerender } = render(<VmRankChart rows={[r("a", 80, "red")]} cfg={cfg} hrefFor={() => "/"} />);
    expect(screen.queryByText("VM edisi sebelumnya")).toBeNull();
    rerender(<VmRankChart rows={[r("a", 80, "red", 70)]} cfg={cfg} hrefFor={() => "/"} />);
    expect(screen.getByText("VM edisi sebelumnya")).toBeInTheDocument();
  });

  it("legend labels follow the configured thresholds", () => {
    render(<VmRankChart rows={[r("a", 80, "red")]} cfg={{ tierGoldMin: 50, tierRedMin: 70 }} hrefFor={() => "/"} />);
    expect(screen.getByText("Tinggi (> 70)")).toBeInTheDocument();
    expect(screen.getByText("Sedang (50–70)")).toBeInTheDocument();
  });
});
