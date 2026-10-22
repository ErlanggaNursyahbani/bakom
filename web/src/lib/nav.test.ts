import { describe, expect, it } from "vitest";
import { PRODUCT_NAV, pageContext } from "./nav";

describe("pageContext", () => {
  it("names the module and its section for module pages and their detail routes", () => {
    expect(pageContext("/")).toEqual({ eyebrow: "Modul · Situasi nasional", title: "Command Overview" });
    expect(pageContext("/kl/prabowo-subianto")).toEqual({ eyebrow: "Modul · Kementerian & lembaga", title: "K/L Watch" });
  });

  it("labels system, admin and account pages, with a fallback for anything else", () => {
    expect(pageContext("/panduan").eyebrow).toBe("Sistem · Panduan & referensi");
    expect(pageContext("/admin/log")).toEqual({ eyebrow: "Sistem · Admin", title: "Log Audit" });
    expect(pageContext("/profil").title).toBe("Profil & keamanan");
    expect(pageContext("/design")).toEqual({ eyebrow: "Sistem", title: "COMINT" });
  });

  it("keeps the seven numbered modules in the old COMINT order", () => {
    expect(PRODUCT_NAV.map((n) => n.href)).toEqual(["/", "/presiden", "/kl", "/media", "/program", "/isu", "/laporan"]);
  });
});
