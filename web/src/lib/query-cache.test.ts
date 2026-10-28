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

  // A lazy query like postgres.js's: it only hits the database when awaited. `executed` counts those hits.
  const make = (rows: unknown[] = [{ at: new Date(0) }]) => {
    const state = { executed: 0 };
    const run = vi.fn((..._a: unknown[]) => ({
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        state.executed++;
        return Promise.resolve(rows).then(res, rej);
      },
    }));
    return Object.assign(run, { state });
  };

  it("serves a repeated pipeline read from memory and keeps Date a Date", async () => {
    const run = make();
    const a = await (cachedQuery(run, [tag("select count(*) from articles where issue_key = "), "x"]) as Promise<{ at: Date }[]>);
    await cachedQuery(run, [tag("select count(*) from articles where issue_key = "), "x"]);
    expect(run.state.executed).toBe(1);
    expect(a[0].at).toBeInstanceOf(Date);
  });

  it("keys on the parameters", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues where key = "), "a"]);
    await cachedQuery(run, [tag("select 1 from issues where key = "), "b"]);
    expect(run.state.executed).toBe(2);
  });

  it("expires after the ttl", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues")]);
    vi.advanceTimersByTime(91_000);
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(run.state.executed).toBe(2);
  });

  it("never caches user-owned or auth tables, even joined with pipeline ones", async () => {
    const run = make();
    for (const q of ["select * from sessions where id = ", "select a.id from articles a join users u on true", "select count(*) from notifications"]) {
      await cachedQuery(run, [tag(q), "x"]);
      await cachedQuery(run, [tag(q), "x"]);
    }
    expect(run.state.executed).toBe(6);
  });

  it("skips non-primitive parameters (nested sql fragments)", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from articles where "), { fragment: true }]);
    await cachedQuery(run, [tag("select 1 from articles where "), { fragment: true }]);
    expect(run.state.executed).toBe(2);
  });

  it("a write clears everything", async () => {
    const run = make();
    await cachedQuery(run, [tag("select 1 from issues")]);
    await cachedQuery(run, [tag("update issues set active = true")]);
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(run.state.executed).toBe(3);
  });

  it("does not keep a failed query", async () => {
    let calls = 0;
    const run = vi.fn((..._a: unknown[]) => ({
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        calls++;
        return (calls === 1 ? Promise.reject(new Error("boom")) : Promise.resolve([])).then(res, rej);
      },
    }));
    await expect(cachedQuery(run, [tag("select 1 from issues")])).rejects.toThrow("boom");
    await cachedQuery(run, [tag("select 1 from issues")]);
    expect(calls).toBe(2);
  });

  it("returns the real lazy query, so it still works as an inline fragment", async () => {
    const run = make();
    const q = cachedQuery(run, [tag("select max(d) from issues")]);
    expect(run.state.executed).toBe(0); // nothing ran until it is awaited
    expect(q).toBe(run.mock.results[0].value);
    await q;
    expect(run.state.executed).toBe(1);
  });
});
