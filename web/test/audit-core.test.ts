import { describe, expect, it } from "vitest";
import { GENESIS_HASH, canonicalJson, computeAuditHash, findChainBreak, type ChainRow } from "@/lib/audit-core";

function chain(n: number): ChainRow[] {
  const rows: ChainRow[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const f = {
      ts: new Date(Date.UTC(2026, 9, 20, 0, i)),
      actorId: "00000000-0000-0000-0000-000000000001",
      action: "brief.edit",
      targetType: "brief",
      targetId: String(i),
      meta: { b: 2, a: [1, { y: true, x: null }] },
      ip: "127.0.0.1",
    };
    const hash = computeAuditHash(prev, f);
    rows.push({ ...f, id: i, prevHash: prev, hash });
    prev = hash;
  }
  return rows;
}

describe("audit hash chain", () => {
  it("canonical JSON ignores key order (jsonb round-trip safe)", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  });

  it("an untouched chain verifies", () => {
    expect(findChainBreak(chain(5))).toBeNull();
  });

  it("detects an edited row", () => {
    const rows = chain(5);
    rows[2] = { ...rows[2], meta: { tampered: true } };
    expect(findChainBreak(rows)).toBe(3);
  });

  it("detects a deleted row", () => {
    const rows = chain(5);
    rows.splice(1, 1);
    expect(findChainBreak(rows)).toBe(3);
  });
});
