import { describe, expect, it } from "vitest";
import { passwordProblem } from "@/lib/auth/password";
import {
  actionGroups,
  actionTone,
  csvCell,
  csvRow,
  filterQuery,
  pageInfo,
  parseAuditFilter,
  wibDayRange,
} from "@/lib/admin/audit-filter";
import {
  editionFreshness,
  expectedEditionDate,
  fmtDuration,
  healthHeadline,
  runState,
  sourceState,
} from "@/lib/admin/health";
import { checkCreate, checkCredentialReset, checkRoleChange, checkSetActive, tierRules, usersHeadline } from "@/lib/admin/rules";
import { generateTempPassword } from "@/lib/admin/temp-password";
import { describeUserAgent, sessionRef } from "@/lib/admin/sessions";
import { parseFormNumber, sessionSchema, viralFromForm, viralProblem } from "@/lib/admin/settings-form";
import { DEFAULT_VIRAL_CONFIG } from "@/lib/viral";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("user rules", () => {
  const sa = { id: A, role: "super_admin" as const };
  const ad = { id: A, role: "admin" as const };
  const otherSuper = { id: B, role: "super_admin" as const, active: true };
  const analyst = { id: B, role: "analyst" as const, active: true };

  it("never demotes or deactivates the last active Super Admin", () => {
    expect(checkRoleChange(sa, otherSuper, "admin", 1).ok).toBe(false);
    expect(checkRoleChange(sa, otherSuper, "admin", 2).ok).toBe(true);
    expect(checkSetActive(sa, otherSuper, false, 1).ok).toBe(false);
    expect(checkSetActive(sa, otherSuper, false, 2).ok).toBe(true);
  });

  it("keeps at most two active Super Admins", () => {
    expect(checkRoleChange(sa, analyst, "super_admin", 2).ok).toBe(false);
    expect(checkRoleChange(sa, analyst, "super_admin", 1).ok).toBe(true);
    expect(checkSetActive(sa, { ...otherSuper, active: false }, true, 2).ok).toBe(false);
    expect(checkCreate(sa, "super_admin", 2).ok).toBe(false);
    expect(checkCreate(sa, "super_admin", 1).ok).toBe(true);
  });

  it("lets Admin manage only Analyst, Operator and Viewer", () => {
    expect(checkRoleChange(ad, otherSuper, "viewer", 2)).toMatchObject({ ok: false, error: expect.stringMatching(/Super Admin/) });
    expect(checkRoleChange(ad, { ...analyst, role: "admin" }, "viewer", 2).ok).toBe(false);
    expect(checkRoleChange(ad, analyst, "admin", 1).ok).toBe(false);
    expect(checkRoleChange(ad, analyst, "operator", 1).ok).toBe(true);
    expect(checkSetActive(ad, otherSuper, false, 2).ok).toBe(false);
    expect(checkCredentialReset(ad, otherSuper).ok).toBe(false);
    expect(checkCredentialReset(ad, analyst).ok).toBe(true);
    expect(checkCreate(ad, "admin", 1).ok).toBe(false);
    expect(checkCreate(ad, "viewer", 1).ok).toBe(true);
    expect(checkCreate({ id: A, role: "analyst" }, "viewer", 1).ok).toBe(false);
  });

  it("blocks changing your own role and no-op changes", () => {
    expect(checkRoleChange(sa, { ...otherSuper, id: A }, "admin", 2).ok).toBe(false);
    expect(checkRoleChange(sa, otherSuper, "super_admin", 2).ok).toBe(false);
  });

  it("blocks deactivating yourself and no-op status changes", () => {
    expect(checkSetActive(sa, { id: A, role: "viewer", active: true }, false, 2).ok).toBe(false);
    expect(checkSetActive(sa, { id: B, role: "viewer", active: false }, true, 1).ok).toBe(true);
    expect(checkSetActive(sa, { id: B, role: "viewer", active: true }, true, 1).ok).toBe(false);
  });

  it("sends self credential resets to /profil", () => {
    expect(checkCredentialReset(sa, { id: A, role: "super_admin", active: true }).ok).toBe(false);
    expect(checkCredentialReset(sa, otherSuper).ok).toBe(true);
  });

  it("states the enforced tier rules with the live session settings", () => {
    const rules = tierRules({ idleMinutes: 30, absoluteHours: 12, fourEyes: true });
    expect(rules.join(" ")).toMatch(/30 menit tanpa aktivitas \(Super Admin 15 menit\)/);
    expect(rules.join(" ")).toMatch(/12 jam, atau 30 hari dengan "Ingat saya"/);
    expect(rules.join(" ")).toMatch(/empat mata aktif/);
    expect(tierRules({ idleMinutes: 10, absoluteHours: 8, fourEyes: false }).join(" ")).toMatch(/Super Admin 10 menit[\s\S]*sedang dimatikan/);
  });

  it("generates temporary passwords that pass the password policy and differ", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const pw = generateTempPassword();
      expect(pw).toHaveLength(16);
      expect(passwordProblem(pw)).toBeNull();
      expect(pw).not.toMatch(/[0O1lI]/);
      seen.add(pw);
    }
    expect(seen.size).toBe(200);
  });

  it("writes the factual headline", () => {
    expect(usersHeadline({ active: 1200, withoutMfa: 2, inactive: 0 })).toBe("1.200 pengguna aktif, 2 belum mengaktifkan MFA.");
    expect(usersHeadline({ active: 3, withoutMfa: 0, inactive: 1 })).toBe("3 pengguna aktif, semua sudah memakai MFA.");
  });
});

describe("audit filter", () => {
  it("parses and sanitises URL params", () => {
    const f = parseAuditFilter({
      actor: "not-a-uuid",
      action: "auth.*",
      from: "2026-10-21",
      to: "2026-10-01",
      target: "  brief ",
      page: "-3",
    });
    expect(f).toEqual({ actor: null, action: "auth.*", from: "2026-10-01", to: "2026-10-21", target: "brief", page: 1 });
    expect(parseAuditFilter({ actor: "system", action: "x'; drop", page: "4" })).toMatchObject({
      actor: "system",
      action: null,
      page: 4,
    });
    expect(parseAuditFilter({ actor: A.toUpperCase() }).actor).toBe(A);
  });

  it("converts WIB day ranges to UTC instants (to is inclusive)", () => {
    const { fromTs, toTs } = wibDayRange("2026-10-20", "2026-10-20");
    expect(fromTs?.toISOString()).toBe("2026-10-19T17:00:00.000Z");
    expect(toTs?.toISOString()).toBe("2026-10-20T17:00:00.000Z");
    expect(wibDayRange(null, null)).toEqual({ fromTs: null, toTs: null });
  });

  it("builds links that keep filters and drop page 1", () => {
    const f = parseAuditFilter({ action: "brief.publish", page: "3" });
    expect(filterQuery(f)).toBe("?action=brief.publish&page=3");
    expect(filterQuery(f, { page: 1 })).toBe("?action=brief.publish");
    expect(filterQuery(parseAuditFilter({}))).toBe("");
  });

  it("paginates and clamps", () => {
    expect(pageInfo(0, 1)).toMatchObject({ pages: 1, page: 1, firstRow: 0, lastRow: 0, hasNext: false });
    expect(pageInfo(120, 3, 50)).toMatchObject({ page: 3, offset: 100, firstRow: 101, lastRow: 120, hasPrev: true, hasNext: false });
    expect(pageInfo(120, 99, 50).page).toBe(3);
  });

  it("escapes CSV and neutralises spreadsheet formulas", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1+2")).toBe("'-1+2");
    expect(csvCell(null)).toBe("");
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
    expect(csvRow([1, "x\ny"])).toBe('1,"x\ny"\r\n');
  });

  it("colours and groups actions", () => {
    expect(actionTone("auth.login_failed")).toBe("negative");
    expect(actionTone("settings.update")).toBe("gold");
    expect(actionTone("brief.publish")).toBe("positive");
    expect(actionTone("view.page")).toBe("neutral");
    expect(actionGroups(["view.page", "auth.login", "auth.logout"])).toEqual(["auth.*", "view.*"]);
  });
});

describe("health rules", () => {
  // 2026-10-21 07:00 WIB = 00:00 UTC
  const before8 = new Date("2026-10-21T00:00:00Z");
  const after8 = new Date("2026-10-21T02:00:00Z");

  it("expects yesterday's edition before 08.00 WIB, today's after", () => {
    expect(expectedEditionDate(before8)).toBe("2026-10-20");
    expect(expectedEditionDate(after8)).toBe("2026-10-21");
  });

  it("flags stale and missing editions", () => {
    const asOf = new Date("2026-10-20T00:30:00Z");
    expect(editionFreshness("2026-10-20", asOf, before8)).toMatchObject({ state: "fresh", daysBehind: 0 });
    expect(editionFreshness("2026-10-20", asOf, after8)).toMatchObject({ state: "stale", daysBehind: 1 });
    expect(editionFreshness("2026-10-20", asOf, after8).ageHours).toBeCloseTo(25.5);
    expect(editionFreshness(null, null, after8).state).toBe("missing");
  });

  it("classifies sources and runs", () => {
    const now = after8;
    const h = (n: number) => new Date(now.getTime() - n * 3_600_000);
    expect(sourceState({ lastOkAt: h(1), lastErrorAt: null }, now)).toBe("ok");
    expect(sourceState({ lastOkAt: h(2), lastErrorAt: h(1) }, now)).toBe("error");
    expect(sourceState({ lastOkAt: h(1), lastErrorAt: h(1) }, now)).toBe("error"); // partial failure, same ms
    expect(sourceState({ lastOkAt: h(30), lastErrorAt: null }, now)).toBe("stale");
    expect(sourceState({ lastOkAt: null, lastErrorAt: null }, now)).toBe("never");
    expect(runState("running", h(3), now)).toBe("stuck");
    expect(runState("running", h(1), now)).toBe("running");
    expect(runState("failed", h(3), now)).toBe("failed");
  });

  it("formats durations in Indonesian", () => {
    expect(fmtDuration(45_000)).toBe("45 dtk");
    expect(fmtDuration(192_000)).toBe("3 mnt 12 dtk");
    expect(fmtDuration(3_840_000)).toBe("1 jam 4 mnt");
    expect(fmtDuration(null)).toBe("—");
  });

  it("puts the worst problem in the headline", () => {
    const fresh = editionFreshness("2026-10-21", null, after8);
    expect(healthHeadline({ freshness: fresh, failedFlows: 0, badSources: 0, chainOk: true, dbOk: true })).toMatch(/normal/);
    expect(healthHeadline({ freshness: fresh, failedFlows: 2, badSources: 0, chainOk: false, dbOk: true })).toBe(
      "Perlu tindakan: rantai log audit rusak, 2 alur pipeline gagal atau macet.",
    );
    expect(healthHeadline({ freshness: fresh, failedFlows: 0, badSources: 0, chainOk: true, dbOk: false })).toMatch(/Basis data/);
  });
});

describe("settings form", () => {
  it("parses Indonesian decimals", () => {
    expect(parseFormNumber("55,5")).toBe(55.5);
    expect(parseFormNumber(" 72 ")).toBe(72);
    expect(parseFormNumber("")).toBeNaN();
    expect(parseFormNumber(null)).toBeNaN();
  });

  it("checks cross-field viral rules", () => {
    expect(viralProblem(DEFAULT_VIRAL_CONFIG)).toBeNull();
    expect(viralProblem({ ...DEFAULT_VIRAL_CONFIG, tierGoldMin: 80 })).toMatch(/Sedang/);
    expect(viralProblem({ ...DEFAULT_VIRAL_CONFIG, siagaVmMid: 90 })).toMatch(/VM/);
    expect(viralProblem({ ...DEFAULT_VIRAL_CONFIG, siagaKontraHigh: 40 })).toMatch(/kontra/);
    expect(viralProblem({ ...DEFAULT_VIRAL_CONFIG, tierRedMin: 101 })).toMatch(/0–100/);
    const form = new FormData();
    for (const [k, v] of Object.entries(DEFAULT_VIRAL_CONFIG)) form.set(k, String(v));
    form.set("tierGoldMin", "");
    expect(viralProblem(viralFromForm(form))).toMatch(/0–100/);
  });

  it("validates session timeouts", () => {
    expect(sessionSchema.safeParse({ idleMinutes: 30, absoluteHours: 12 }).success).toBe(true);
    expect(sessionSchema.safeParse({ idleMinutes: 2, absoluteHours: 12 }).success).toBe(false);
    expect(sessionSchema.safeParse({ idleMinutes: 90, absoluteHours: 1 }).success).toBe(false);
    expect(sessionSchema.safeParse({ idleMinutes: 30.5, absoluteHours: 12 }).success).toBe(false);
  });
});

describe("sessions", () => {
  it("gives a stable opaque ref that does not reveal the hash", () => {
    const r = sessionRef("abc");
    expect(r).toMatch(/^[0-9a-f]{24}$/);
    expect(sessionRef("abc")).toBe(r);
    expect(sessionRef("abd")).not.toBe(r);
  });

  it("describes user agents", () => {
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
      ),
    ).toBe("Chrome · macOS");
    expect(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile Safari/604.1")).toBe(
      "Safari · iOS",
    );
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537 Edg/130")).toBe("Edge · Windows");
    expect(describeUserAgent(null)).toBe("Perangkat tidak dikenal");
    expect(describeUserAgent("curl/8")).toBe("Perangkat tidak dikenal");
  });
});
