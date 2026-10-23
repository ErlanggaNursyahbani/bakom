import { describe, expect, it } from "vitest";
import type { ActorEntry } from "./actorDb";
import { buildProfile } from "./profile";
import { profileHtml } from "./profileHtml";

const actor: ActorEntry = {
  key: "i:<x>",
  name: `<script>alert("x")</script>`,
  kind: "instansi",
  role: "Lembaga · A & B",
  slug: null,
  institution: null,
  stance: "netral",
  counts: { kontra: 0, netral: 0, pro: 0 },
  statements: 0,
  mentions: 1,
  issues: [{ key: "mbg", label: "MBG", statements: 0, articles: 1 }],
  risk: null,
};

describe("profileHtml", () => {
  const report = buildProfile({
    actor,
    institution: null,
    colleagues: [],
    position: null,
    group: null,
    statements: [],
    registerDate: null,
    articles: [{ title: `Judul "x" <b>`, url: "https://a.id/?q=1&r=2", outlet: "Kompas", publishedAt: new Date("2026-10-20T00:00:00Z"), sentiment: null, jev: false }],
    window: { from: new Date("2026-10-13T00:00:00Z"), to: new Date("2026-10-20T00:00:00Z") },
    coActors: [],
    curatedSentiment: [],
    sentimentDate: null,
    watch: [],
    snapshotDate: null,
    arahan: [],
    arahanDate: null,
    kl: null,
    generatedAt: new Date("2026-10-20T00:00:00Z"),
  });
  const html = profileHtml(report, { email: "a@b.id", downloadId: "id-1", downloadedAt: new Date("2026-10-20T01:00:00Z") });

  it("escapes every value and carries no script", () => {
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Judul &quot;x&quot; &lt;b&gt;");
    expect(html).toContain('href="https://a.id/?q=1&amp;r=2"');
  });
  it("is one document with all sections, the ego network and the downloader in the footer", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.match(/<section /g)).toHaveLength(report.sections.length);
    expect(html).toContain('<svg class="ego"');
    expect(html).toContain("Diunduh oleh a@b.id");
    expect(html).not.toMatch(/<link |src="http/);
  });
});
