import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cachedQuery, clearQueryCache } from "./query-cache";

function tag(text: string): string[] & { raw: string[] } {
  return Object.assign([text], { raw: [text] });
}

describe("cachedQuery", () => {
  beforeEach(() => {
    process.env.BAKOM_QUERY_CACHE_SECONDS = "90";
    clearQueryCache();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.BAKOM_QUERY_CACHE_SECONDS;
  });

  const make = () => vi.fn(async () => [{ at: new Date(0) }]);

  it("serves a repeated pipeline read from memory and keeps Date a Date", async () => {
    const run = make();
    const a = await (cachedQuery(run, [tag("select count(*) from articles where issue_key = "), "x"]) as Promise<{ at: Date }[]>);
    await cachedQuery(run, [tag("select count(*) from articles where issue_key = "), "x"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(a[0].at).toBeInstanceOf(Date);
  });

  it("keys on the parameters", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues where key = "), "a"]);
    await cachedQuery(run, [tag("select 1 from issues where key = "), "b"]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("expires after the ttl", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues")]);
    vi.advanceTimersByTime(91_000);
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("never caches user-owned or auth tables, even joined with pipeline ones", async () => {
    const run = make();
    for (const q of ["select * from sessions where id = ", "select a.id from articles a join users u on true", "select count(*) from notifications"]) {
      await cachedQuery(run, [tag(q), "x"]);
      await cachedQuery(run, [tag(q), "x"]);
    }
    expect(run).toHaveBeenCalledTimes(6);
  });

  it("skips non-primitive parameters (nested sql fragments)", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from articles where "), { fragment: true }]);
    await cachedQuery(run, [tag("select 1 from articles where "), { fragment: true }]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("a write clears everything", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues")]);
    await cachedQuery(run, [tag("update issues set active = true")]);
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("does not keep a failed query", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue([]);
    await expect(cachedQuery(run, [tag("select 1 from issues")])).rejects.toThrow("boom");
    await Promise.resolve();
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
