import { describe, expect, it } from "vitest";
import { buildCommands } from "./commands";

const editions = [
  { date: "2026-10-22", kind: "pipeline" as const, complete: false },
  { date: "2026-10-20", kind: "curated" as const, complete: false },
  { date: "2026-10-19", kind: "curated" as const, complete: false },
];
const base = { isAdmin: false, canProfile: true, canDraft: true, editions, pathname: "/isu", search: new URLSearchParams("d=2026-10-20"), hits: [] };
const groups = (q: string, extra = {}) => [...new Set(buildCommands({ ...base, q, ...extra }).map((c) => c.group))];

describe("buildCommands", () => {
  it("lists every group when idle, modules numbered 1–8 and keeping the selected date", () => {
    expect(groups("")).toEqual(["Modul", "Profiling aktor", "Tanggal", "Report cepat", "Panduan", "Sistem", "Akun"]);
    const cmds = buildCommands({ ...base, q: "" });
    const modules = cmds.filter((c) => c.group === "Modul");
    expect(modules.map((c) => c.hint)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(modules[7]).toMatchObject({ label: "Organisasi Deputi I", href: "/org?d=2026-10-20" });
    expect(cmds.find((c) => c.group === "Panduan")?.href).toBe("/panduan#vm");
    expect(cmds.find((c) => c.label === "Logout")?.logout).toBe(true);
    expect(cmds.find((c) => c.label === "Generate Daily Brief")?.href).toBe("/laporan?d=2026-10-20&cepat=daily");
  });

  it("jumps to an edition on the current page", () => {
    const day = buildCommands({ ...base, q: "19 okt" }).find((c) => c.group === "Tanggal");
    expect(day).toMatchObject({ label: "Buka edisi Senin, 19 Okt 2026", sublabel: "Edisi kurasi", href: "/isu?d=2026-10-19" });
  });

  it("offers profiling and a custom topic report for a typed query, after server hits", () => {
    const hits = [{ type: "Tokoh", label: "Prabowo Subianto", href: "/kl/prabowo-subianto" }];
    const cmds = buildCommands({ ...base, q: "pangan murah", hits });
    expect(cmds.find((c) => c.group === "Hasil pencarian")).toMatchObject({ label: "Prabowo Subianto", sublabel: "Tokoh" });
    expect(cmds.find((c) => c.group === "Profiling aktor")?.href).toBe("/isu?d=2026-10-20&q=pangan+murah");
    expect(cmds.find((c) => c.group === "Report topik custom")).toMatchObject({
      label: "Buat report topik: “pangan murah”",
      href: "/laporan?d=2026-10-20&topik=pangan+murah",
    });
  });

  it("needs three characters for a topic report and hides admin menus from non-admins", () => {
    expect(groups("ma")).not.toContain("Report topik custom");
    expect(buildCommands({ ...base, q: "log audit" }).some((c) => c.label === "Log Audit")).toBe(false);
    expect(buildCommands({ ...base, q: "log audit", isAdmin: true }).some((c) => c.label === "Log Audit")).toBe(true);
  });

  it("hides profiling and report generation from a tier without those capabilities (Viewer)", () => {
    const viewer = buildCommands({ ...base, q: "pangan murah", canProfile: false, canDraft: false }).map((c) => c.group);
    expect(viewer).not.toContain("Profiling aktor");
    expect(viewer).not.toContain("Report topik custom");
    expect(buildCommands({ ...base, q: "", canDraft: false }).some((c) => c.group === "Report cepat")).toBe(false);
  });
});
