import { describe, expect, it } from "vitest";
import { PRODUCT_NAV, pageTitle } from "./nav";

describe("pageTitle", () => {
  it("names the module for module pages and their detail routes", () => {
    expect(pageTitle("/")).toBe("Command Overview");
    expect(pageTitle("/kl/prabowo-subianto")).toBe("K/L Watch");
    expect(pageTitle("/org")).toBe("Organisasi Deputi I");
  });

  it("labels system, admin and account pages, with a fallback for anything else", () => {
    expect(pageTitle("/panduan")).toBe("Knowledge Management");
    expect(pageTitle("/admin/log")).toBe("Log Audit");
    expect(pageTitle("/profil")).toBe("Profil & keamanan");
    expect(pageTitle("/design")).toBe("COMINT");
  });

  it("keeps the eight numbered modules in the old COMINT order", () => {
    expect(PRODUCT_NAV.map((n) => n.href)).toEqual(["/", "/presiden", "/kl", "/media", "/program", "/isu", "/laporan", "/org"]);
  });
});
