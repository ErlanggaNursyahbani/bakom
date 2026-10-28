import { describe, expect, it } from "vitest";
import { olrPrefetchFor, setOlrPrefetchAdmin } from "./prefetch";

describe("olrPrefetchFor", () => {
  it("maps page hrefs to the URL the page passes to useOlr", () => {
    expect(olrPrefetchFor("/")).toBe("/api/olr/overview");
    expect(olrPrefetchFor("/?d=2026-10-27&r=7d&isu=mbg")).toBe("/api/olr/overview?d=2026-10-27&r=7d");
    expect(olrPrefetchFor("/?d=2026-10-27&isu=mbg")).toBe("/api/olr/overview?d=2026-10-27");
    expect(olrPrefetchFor("/presiden?d=2026-10-27&p=wapres")).toBe("/api/olr/presiden?d=2026-10-27");
    expect(olrPrefetchFor("/presiden/?r=7d")).toBe("/api/olr/presiden?r=7d");
  });

  it("maps module pages, dynamic segments and filters", () => {
    expect(olrPrefetchFor("/kl?d=2026-10-27&tab=register")).toBe("/api/olr/kl?d=2026-10-27");
    expect(olrPrefetchFor("/isu?r=7d&step=isu&isu=x")).toBe("/api/olr/isu?r=7d&step=isu");
    expect(olrPrefetchFor("/isu/bbm?d=2026-10-27")).toBe("/api/olr/isu/bbm?d=2026-10-27");
    expect(olrPrefetchFor("/program/mbg")).toBe("/api/olr/program/mbg");
    expect(olrPrefetchFor("/kl/prabowo?d=2026-10-27")).toBe("/api/olr/kl/profile?d=2026-10-27&slug=prabowo");
    expect(olrPrefetchFor("/media?cakupan=nasional&klaster=k1")).toBe("/api/olr/media?cakupan=nasional");
    expect(olrPrefetchFor("/laporan?tab=draf&galat=x")).toBe("/api/olr/laporan?tab=draf");
  });

  it("prefetches Sistem pages for admins only", () => {
    expect(olrPrefetchFor("/admin/pengaturan")).toBeNull();
    setOlrPrefetchAdmin(true);
    expect(olrPrefetchFor("/admin/pengaturan")).toBe("/api/olr/admin/pengaturan");
    expect(olrPrefetchFor("/admin/log?action=auth.*")).toBe("/api/olr/admin/log?action=auth.*");
    setOlrPrefetchAdmin(false);
  });

  it("returns null for unregistered or external hrefs", () => {
    expect(olrPrefetchFor("/laporan/verifikasi")).toBeNull();
    expect(olrPrefetchFor("/api/olr/admin/log/export")).toBeNull();
    expect(olrPrefetchFor("https://example.com/presiden")).toBeNull();
    expect(olrPrefetchFor("/toString")).toBeNull();
  });
});
