import { describe, expect, it, vi } from "vitest";
import {
  CAPABILITIES,
  CAPABILITY_DEFS,
  ROLES,
  can,
  canDownloadBrief,
  canOpenSystemArea,
  grantOf,
  isRole,
  manageableRoles,
  type Capability,
  type Role,
} from "./capabilities";
import { sessionLimits } from "./session";

const as = (role: Role) => ({ role });
const tiersWith = (cap: Capability) => ROLES.filter((r) => can(as(r), cap));

describe("capability map", () => {
  it("defines a label and a grant for every capability × tier", () => {
    expect(CAPABILITIES).toHaveLength(12);
    for (const cap of CAPABILITIES) {
      expect(CAPABILITY_DEFS[cap].label.length).toBeGreaterThan(3);
      for (const role of ROLES) expect(grantOf(role, cap)).not.toBeUndefined();
    }
  });

  it("matches the v4.5 tiers on the real features", () => {
    expect(tiersWith("lihat_modul")).toEqual(ROLES);
    expect(tiersWith("buat_draf_laporan")).toEqual(["super_admin", "admin", "analyst", "operator"]);
    expect(tiersWith("ajukan_laporan")).toEqual(["super_admin", "admin", "analyst"]);
    expect(tiersWith("setujui_terbitkan_laporan")).toEqual(["super_admin", "admin"]);
    expect(tiersWith("profiling_aktor")).toEqual(["super_admin", "admin", "analyst"]);
    expect(tiersWith("tugaskan_aksi")).toEqual(["super_admin", "admin", "analyst"]);
    expect(tiersWith("ubah_status_aksi")).toEqual(["super_admin", "admin", "analyst", "operator"]);
    expect(tiersWith("ekspor_csv")).toEqual(["super_admin", "admin", "analyst", "operator"]);
    expect(tiersWith("kelola_pengguna")).toEqual(["super_admin", "admin"]);
    expect(tiersWith("lihat_log_audit")).toEqual(["super_admin", "admin"]);
    expect(tiersWith("ubah_pengaturan")).toEqual(["super_admin"]);
  });

  it("treats a limited grant as allowed and enforces its limit separately", () => {
    expect(typeof grantOf("viewer", "unduh_pdf")).toBe("string");
    expect(can(as("viewer"), "unduh_pdf")).toBe(true);
    expect(canDownloadBrief(as("viewer"), "published")).toBe(true);
    expect(canDownloadBrief(as("viewer"), "in_review")).toBe(false);
    expect(canDownloadBrief(as("operator"), "draft")).toBe(true);
  });

  it("denies everything without a user", () => {
    expect(can(null, "lihat_modul")).toBe(false);
    expect(canOpenSystemArea(undefined)).toBe(false);
  });

  it("opens the Sistem area to Super Admin and Admin only", () => {
    expect(ROLES.filter((r) => canOpenSystemArea(as(r)))).toEqual(["super_admin", "admin"]);
  });

  it("limits who manages which tier", () => {
    expect(manageableRoles("super_admin")).toEqual(ROLES);
    expect(manageableRoles("admin")).toEqual(["analyst", "operator", "viewer"]);
    expect(manageableRoles("analyst")).toEqual([]);
  });

  it("recognises only the five roles", () => {
    expect(isRole("viewer")).toBe(true);
    expect(isRole("user")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});

describe("sessionLimits", () => {
  it("keeps every tier signed in for 8 idle hours in demo mode", () => {
    vi.stubEnv("BAKOM_DEMO_NO_LOGIN", "1");
    vi.stubEnv("BAKOM_DEMO_PUBLIC", "1");
    try {
      expect(sessionLimits({ idleMinutes: 30, absoluteHours: 12 }, "super_admin").idleMs).toBe(8 * 60 * 60_000);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  const setting = { idleMinutes: 30, absoluteHours: 12 };
  const H = 3_600_000;

  it("keeps the setting by default", () => {
    expect(sessionLimits(setting, "analyst")).toEqual({ idleMs: 30 * 60_000, absoluteMs: 12 * H });
  });

  it("gives 'Ingat saya' 30 days but keeps the idle timeout", () => {
    expect(sessionLimits(setting, "viewer", true)).toEqual({ idleMs: 30 * 60_000, absoluteMs: 30 * 24 * H });
  });

  it("caps Super Admin idle at 15 minutes and ignores 'Ingat saya'", () => {
    expect(sessionLimits(setting, "super_admin", true)).toEqual({ idleMs: 15 * 60_000, absoluteMs: 12 * H });
    expect(sessionLimits({ idleMinutes: 10, absoluteHours: 12 }, "super_admin").idleMs).toBe(10 * 60_000);
  });

  it("falls back to the defaults on an invalid setting", () => {
    expect(sessionLimits({ idleMinutes: 1 }, "admin")).toEqual({ idleMs: 30 * 60_000, absoluteMs: 12 * H });
  });
});
