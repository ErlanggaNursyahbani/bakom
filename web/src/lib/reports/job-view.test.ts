import { describe, expect, it } from "vitest";
import { activeDuplicate, failureText, fmtElapsed, jobView, queuedMessage, topicError, type JobKey } from "./job-view";

describe("jobView", () => {
  it("queued: waiting copy, no active step", () => {
    const v = jobView({ status: "queued", stage: null, progress: 0 });
    expect(v.headline).toBe("Menunggu antrean…");
    expect(v.stageIndex).toBe(-1);
    expect(v.steps.map((s) => s.state)).toEqual(["todo", "todo", "todo", "todo"]);
  });

  it("running: stage n of 4, earlier stages done", () => {
    const v = jobView({ status: "running", stage: "narasi", progress: 43.6 });
    expect(v.headline).toBe("Sedang dibuat · Tahap 2 dari 4: Menulis narasi");
    expect(v.steps.map((s) => s.state)).toEqual(["done", "active", "todo", "todo"]);
    expect(v.progress).toBe(44);
  });

  it("running without a stage yet starts at the first", () => {
    expect(jobView({ status: "running", stage: null, progress: 0 }).stageIndex).toBe(0);
  });

  it("done: every step checked, 100%", () => {
    const v = jobView({ status: "done", stage: null, progress: 90 });
    expect(v.steps.every((s) => s.state === "done")).toBe(true);
    expect(v.progress).toBe(100);
  });

  it("failed: nothing marked done", () => {
    const v = jobView({ status: "failed", stage: "html", progress: 80 });
    expect(v.headline).toBe("Laporan gagal dibuat");
    expect(v.steps.every((s) => s.state === "todo")).toBe(true);
  });
});

describe("fmtElapsed", () => {
  it.each([
    [0, "0:00"],
    [12, "0:12"],
    [125, "2:05"],
    [3723, "1:02:03"],
    [-4, "0:00"],
  ])("%s s -> %s", (s, out) => expect(fmtElapsed(s)).toBe(out));
});

describe("failureText", () => {
  it("translates technical errors", () => {
    expect(failureText("ValueError: laporan media_v2 belum tersedia dari data edisi (builder belum ada)")).toMatch(/belum bisa dibuat/);
    expect(failureText("TimeoutError: timed out")).toMatch(/terlalu lama/);
    expect(failureText("KeyError: 'x'")).toMatch(/galat teknis/);
    expect(failureText(null)).toMatch(/tidak diketahui/);
  });
  it("keeps the worker's own Indonesian sentence", () => {
    expect(failureText("Worker berhenti saat menyusun laporan; coba lagi.")).toBe("Worker berhenti saat menyusun laporan; coba lagi.");
  });
});

describe("topicError", () => {
  it("rejects empty and short, accepts a real request", () => {
    expect(topicError("  ")).toMatch(/Tulis topik/);
    expect(topicError("ab")).toMatch(/minimal 3/);
    expect(topicError("harga cabai")).toBeNull();
  });
});

describe("queuedMessage", () => {
  it("names the report and the short date", () => {
    expect(queuedMessage("daily_lite", "2026-10-28")).toBe("Daily Brief Lite 28 Okt masuk antrean");
  });
});

describe("activeDuplicate", () => {
  const job = (o: Partial<JobKey>): JobKey => ({ kind: "daily_lite", editionDate: "2026-10-28", params: {}, status: "running", requestedBy: "u1", ...o });
  const want = { kind: "daily_lite" as const, date: "2026-10-28", userId: "u1" };

  it("finds the same kind + date queued or running by this user", () => {
    expect(activeDuplicate([job({ status: "queued" })], want)).toBeDefined();
    expect(activeDuplicate([job({ editionDate: new Date("2026-10-28T00:00:00Z") })], want)).toBeDefined();
  });
  it("ignores finished, other users, other dates and other topics", () => {
    expect(activeDuplicate([job({ status: "done" }), job({ status: "failed" })], want)).toBeUndefined();
    expect(activeDuplicate([job({ requestedBy: "u2" })], want)).toBeUndefined();
    expect(activeDuplicate([job({ editionDate: "2026-10-27" })], want)).toBeUndefined();
    expect(activeDuplicate([job({ kind: "topik", params: { request: "cabai" } })], { ...want, kind: "topik", request: "beras" })).toBeUndefined();
    expect(activeDuplicate([job({ kind: "topik", params: { request: "Cabai " } })], { ...want, kind: "topik", request: "cabai" })).toBeDefined();
  });
});
