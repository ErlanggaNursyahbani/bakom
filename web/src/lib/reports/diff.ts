/**
 * Word-level diff for brief versions (Myers O((N+M)·D)). Pure.
 * Tokens are words and whitespace runs, so joining all segments of one side reproduces that side exactly.
 */

export type DiffOp = "eq" | "add" | "del";
export interface DiffSegment {
  op: DiffOp;
  text: string;
}

/** Above this edit distance a section is shown as fully replaced (keeps memory bounded). */
const MAX_EDIT_DISTANCE = 2500;

export function tokenize(s: string): string[] {
  return s.match(/\s+|[^\s]+/g) ?? [];
}

function push(out: DiffSegment[], op: DiffOp, text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.op === op) last.text += text;
  else out.push({ op, text });
}

export function diffWords(before: string, after: string): DiffSegment[] {
  const a = tokenize(before);
  const b = tokenize(after);
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;

  const out: DiffSegment[] = [];
  push(out, "eq", a.slice(0, pre).join(""));
  for (const seg of myers(a.slice(pre, a.length - suf), b.slice(pre, b.length - suf))) push(out, seg.op, seg.text);
  push(out, "eq", a.slice(a.length - suf).join(""));
  return out;
}

function myers(a: string[], b: string[]): DiffSegment[] {
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  if (n === 0) return [{ op: "add", text: b.join("") }];
  if (m === 0) return [{ op: "del", text: a.join("") }];

  const max = Math.min(n + m, MAX_EDIT_DISTANCE);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;

  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2)); // only [-d-1, d+1] is read on backtrack
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }

  if (found < 0) return [{ op: "del", text: a.join("") }, { op: "add", text: b.join("") }];

  // Backtrack from (n, m) through the saved frontiers.
  const ops: DiffSegment[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const frame = trace[d];
    const at = (k: number) => frame[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ op: "eq", text: a[--x] });
      y--;
    }
    if (down) ops.push({ op: "add", text: b[--y] });
    else ops.push({ op: "del", text: a[--x] });
  }
  while (x > 0 && y > 0) {
    ops.push({ op: "eq", text: a[--x] });
    y--;
  }

  const out: DiffSegment[] = [];
  for (let i = ops.length - 1; i >= 0; i--) push(out, ops[i].op, ops[i].text);
  return out;
}

export interface SectionLike {
  key: string;
  heading: string;
  body_md: string;
}

export interface SectionDiff {
  key: string;
  status: "same" | "changed" | "added" | "removed";
  heading: DiffSegment[];
  body: DiffSegment[];
}

/** Diff two versions section by section (matched by `key`, in the order of the newer version). */
export function diffSections(before: SectionLike[], after: SectionLike[]): SectionDiff[] {
  const old = new Map(before.map((s) => [s.key, s]));
  const seen = new Set<string>();
  const out: SectionDiff[] = [];
  for (const s of after) {
    seen.add(s.key);
    const prev = old.get(s.key);
    if (!prev) {
      out.push({ key: s.key, status: "added", heading: [{ op: "add", text: s.heading }], body: [{ op: "add", text: s.body_md }] });
      continue;
    }
    const same = prev.heading === s.heading && prev.body_md === s.body_md;
    out.push({
      key: s.key,
      status: same ? "same" : "changed",
      heading: diffWords(prev.heading, s.heading),
      body: same ? [{ op: "eq", text: s.body_md }] : diffWords(prev.body_md, s.body_md),
    });
  }
  for (const s of before) {
    if (!seen.has(s.key)) {
      out.push({ key: s.key, status: "removed", heading: [{ op: "del", text: s.heading }], body: [{ op: "del", text: s.body_md }] });
    }
  }
  return out;
}

/** Number of words added / removed (for the history summary). */
export function diffStats(diffs: SectionDiff[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const d of diffs) {
    for (const seg of [...d.heading, ...d.body]) {
      const words = seg.text.match(/[^\s]+/g)?.length ?? 0;
      if (seg.op === "add") added += words;
      else if (seg.op === "del") removed += words;
    }
  }
  return { added, removed };
}
