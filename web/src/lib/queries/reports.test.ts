import { describe, expect, it } from "vitest";
import { shownVersion, toSections } from "./reports";

describe("toSections", () => {
  it("normalises stored content and keeps source pages", () => {
    expect(
      toSections([
        { key: "a", heading: "A", body_md: "x", source_pages: [1, "2"] },
        { heading: 3, body_md: null },
        null,
        "junk",
      ]),
    ).toEqual([
      { key: "a", heading: "A", body_md: "x", source_pages: [1] },
      { key: "bagian-2", heading: "", body_md: "" },
    ]);
    expect(toSections(undefined)).toEqual([]);
  });
});

describe("shownVersion", () => {
  it("shows the published version once published", () => {
    expect(shownVersion({ status: "published", publishedVersion: 3, currentVersion: 4 })).toBe(3);
    expect(shownVersion({ status: "draft", publishedVersion: null, currentVersion: 4 })).toBe(4);
  });
});
