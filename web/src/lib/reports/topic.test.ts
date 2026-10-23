import { describe, expect, it } from "vitest";
import { parseTopicRequest, pickEdition } from "./topic";

const ISSUES = [
  { key: "karhutla", name: "Karhutla", shortName: "Karhutla" },
  { key: "demo-20-oktober", name: "Demo 20 Oktober", shortName: "Demo 20 Okt" },
  { key: "ihsg-msci-danantara", name: "IHSG/MSCI & Danantara", shortName: "IHSG/MSCI" },
  { key: "mbg", name: "MBG", shortName: "MBG" },
];
const TODAY = "2026-10-23";

describe("parseTopicRequest", () => {
  it("reads type, issue and a day-month date", () => {
    expect(parseTopicRequest("sentimen karhutla 19 okt", ISSUES, TODAY)).toMatchObject({
      type: "sentimen",
      issueKey: "karhutla",
      date: "2026-10-19",
      terms: [],
    });
  });

  it("matches an issue by alias and by short name, and keeps leftover words as terms", () => {
    expect(parseTopicRequest("analisis aktor kontra asap riau", ISSUES, TODAY)).toMatchObject({ type: "aktor", issueKey: "karhutla", terms: ["riau"] });
    expect(parseTopicRequest("flash report IHSG", ISSUES, TODAY)).toMatchObject({ type: "flash", issueKey: "ihsg-msci-danantara" });
    expect(parseTopicRequest("rekomendasi MBG hari ini", ISSUES, TODAY)).toMatchObject({ type: "rekomendasi", issueKey: "mbg", date: TODAY });
  });

  it("does not treat the 20 of 'demo 20 oktober' as a date in another month, and reads ISO and kemarin", () => {
    expect(parseTopicRequest("brief demo 20 oktober", ISSUES, TODAY)).toMatchObject({ type: "brief", issueKey: "demo-20-oktober", date: "2026-10-20" });
    expect(parseTopicRequest("analisis mbg 2026-10-18", ISSUES, TODAY).date).toBe("2026-10-18");
    expect(parseTopicRequest("mbg kemarin", ISSUES, TODAY).date).toBe("2026-10-22");
  });

  it("leaves an unknown topic as keywords, without filler words", () => {
    expect(parseTopicRequest("buatkan laporan tentang wisata bahari", ISSUES, TODAY)).toMatchObject({
      type: "analisis",
      issueKey: null,
      date: null,
      terms: ["wisata", "bahari"],
    });
  });
});

describe("pickEdition", () => {
  const editions = ["2026-10-23", "2026-10-20", "2026-10-19"];
  it("uses the named edition, else the newest before it, else the oldest", () => {
    expect(pickEdition("2026-10-20", editions, "2026-10-23")).toEqual({ date: "2026-10-20", exact: true });
    expect(pickEdition("2026-10-21", editions, "2026-10-23")).toEqual({ date: "2026-10-20", exact: false });
    expect(pickEdition("2026-10-01", editions, "2026-10-23")).toEqual({ date: "2026-10-19", exact: false });
    expect(pickEdition(null, editions, "2026-10-23")).toEqual({ date: "2026-10-23", exact: true });
  });
});
