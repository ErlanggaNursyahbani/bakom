/**
 * Safe Markdown → AST for brief sections. Pure, no HTML output: the AST is rendered to React
 * elements by `components/reports/Markdown.tsx`, so raw HTML in the source is shown as text and
 * can never execute. Supported subset (what the briefs use): headings, paragraphs, **bold**,
 * _italic_ / *italic*, `code`, [links](https://…) with a scheme allow-list, ordered/unordered
 * lists (nested by indentation), GFM pipe tables, blockquotes, horizontal rules, fenced code.
 */

export type Inline =
  | { type: "text"; value: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "br" };

export type Align = "left" | "center" | "right" | null;

export type Block =
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: "blockquote"; children: Block[] }
  | { type: "code"; value: string }
  | { type: "hr" };

const MAX_DEPTH = 8;

// Every line regex is linear: no two adjacent unbounded quantifiers over the same characters
// (brief bodies are user input, and a backtracking regex here blocks the whole server).
const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s{0,3}(```|~~~)/;
const QUOTE = /^\s{0,3}>\s?/;
const UL_ITEM = /^(\s*)([-*+])\s+(.*)$/;
const OL_ITEM = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
const SEP_CELL = /^:?-+:?$/;

/** GFM delimiter row ("| --- | :-: |"). Done by splitting, not by one regex, to stay linear. */
function isTableSep(line: string | undefined): boolean {
  return !!line && line.includes("-") && splitRow(line).every((c) => SEP_CELL.test(c));
}

/** Heading text without the optional closing "#"s and surrounding blanks. */
function headingText(raw: string): string {
  let end = raw.length;
  while (end > 0 && (raw[end - 1] === " " || raw[end - 1] === "\t")) end--;
  let hashes = end;
  while (hashes > 0 && raw[hashes - 1] === "#") hashes--;
  // Closing hashes count only when they stand alone (preceded by a blank or nothing).
  if (hashes < end && (hashes === 0 || raw[hashes - 1] === " " || raw[hashes - 1] === "\t")) end = hashes;
  while (end > 0 && (raw[end - 1] === " " || raw[end - 1] === "\t")) end--;
  return raw.slice(0, end);
}

function trimTrailingSpaces(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === " ") end--;
  return s.slice(0, end);
}

function isTableRow(line: string): boolean {
  return /^\s*\|/.test(line) || (line.includes("|") && line.trim().length > 0);
}

function listMatch(line: string): { indent: number; ordered: boolean; start: number; rest: string } | null {
  const ul = UL_ITEM.exec(line);
  if (ul && !HR.test(line)) return { indent: ul[1].length, ordered: false, start: 1, rest: ul[3] };
  const ol = OL_ITEM.exec(line);
  if (ol) return { indent: ol[1].length, ordered: true, start: Number(ol[2]), rest: ol[3] };
  return null;
}

function startsBlock(line: string): boolean {
  return HEADING.test(line) || HR.test(line) || FENCE.test(line) || QUOTE.test(line) || listMatch(line) !== null;
}

/** Split a pipe-table row into raw cell strings (respects `\|` escapes). */
export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "|") {
      cur += "\\|";
      i++;
    } else if (c === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

function parseAlign(sep: string): Align[] {
  return splitRow(sep).map((c) => {
    const l = c.startsWith(":");
    const r = c.endsWith(":");
    return l && r ? "center" : r ? "right" : l ? "left" : null;
  });
}

export function parseMarkdown(src: string): Block[] {
  return parseBlocks(src.replace(/\r\n?/g, "\n").split("\n"), 0);
}

function parseBlocks(lines: string[], depth: number): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++]);
      i++; // closing fence (or EOF)
      out.push({ type: "code", value: body.join("\n") });
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      out.push({ type: "heading", level: h[1].length, children: parseInline(headingText(h[2]), depth) });
      i++;
      continue;
    }

    if (HR.test(line)) {
      out.push({ type: "hr" });
      i++;
      continue;
    }

    if (isTableRow(line) && isTableSep(lines[i + 1])) {
      const head = splitRow(line);
      const align = parseAlign(lines[i + 1]);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && isTableRow(lines[i])) {
        const cells = splitRow(lines[i]);
        rows.push(head.map((_, c) => parseInline(cells[c] ?? "", depth)));
        i++;
      }
      out.push({
        type: "table",
        align: head.map((_, c) => align[c] ?? null),
        head: head.map((c) => parseInline(c, depth)),
        rows,
      });
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && lines[i].trim() && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ""));
      out.push({ type: "blockquote", children: depth < MAX_DEPTH ? parseBlocks(body, depth + 1) : [] });
      continue;
    }

    const lm = listMatch(line);
    if (lm) {
      const items: Block[][] = [];
      const baseIndent = lm.indent;
      while (i < lines.length) {
        const m = listMatch(lines[i]);
        if (!m || m.indent !== baseIndent || m.ordered !== lm.ordered) break;
        const itemLines = [m.rest];
        i++;
        // Continuation: indented lines (incl. nested lists) or lazy paragraph lines.
        while (i < lines.length) {
          const next = lines[i];
          if (!next.trim()) {
            // A blank line ends the item unless the next non-blank line is indented deeper.
            const after = lines[i + 1];
            if (after !== undefined && after.trim() && indentOf(after) > baseIndent) {
              itemLines.push("");
              i++;
              continue;
            }
            break;
          }
          const nm = listMatch(next);
          if (nm && nm.indent <= baseIndent) break;
          if (!nm && indentOf(next) <= baseIndent && startsBlock(next)) break;
          itemLines.push(next.slice(Math.min(indentOf(next), baseIndent + 2)));
          i++;
        }
        items.push(depth < MAX_DEPTH ? parseBlocks(dedent(itemLines), depth + 1) : []);
      }
      out.push({ type: "list", ordered: lm.ordered, start: lm.start, items });
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i]))) {
      if (para.length && isTableRow(lines[i]) && isTableSep(lines[i + 1])) break;
      para.push(lines[i++]);
    }
    out.push({ type: "paragraph", children: parseInline(para.join("\n"), depth) });
  }
  return out;
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function dedent(lines: string[]): string[] {
  const min = Math.min(...lines.filter((l) => l.trim()).map(indentOf));
  return Number.isFinite(min) && min > 0 ? lines.map((l) => l.slice(Math.min(min, indentOf(l)))) : lines;
}

// ---------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------

const ESCAPABLE = "\\`*_{}[]()#+-.!|>~<";

/** Only these link targets are rendered as links; anything else becomes plain text. */
export function safeHref(raw: string): string | null {
  const href = raw.trim().replace(/^<|>$/g, "");
  if (!href || /[\s\u0000-\u001f]/.test(href)) return null;
  if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) return href;
  if (/^\/(?![/\\])/.test(href) || href.startsWith("#")) return href;
  return null;
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

function pushText(out: Inline[], value: string) {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.value += value;
  else out.push({ type: "text", value });
}

/** Index of the closing delimiter for emphasis starting at `from`, or -1. */
function findClose(s: string, delim: string, from: number): number {
  for (let j = from; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "`") {
      const end = s.indexOf("`", j + 1);
      if (end > 0) j = end;
      continue;
    }
    if (!s.startsWith(delim, j)) continue;
    if (j === from) continue; // empty emphasis
    if (/\s/.test(s[j - 1])) continue; // closer must follow non-space
    if (delim.length === 1 && s[j + 1] === delim) {
      j++; // part of a double delimiter: skip both
      continue;
    }
    if (delim[0] === "_" && isWordChar(s[j + delim.length])) continue; // intraword underscore
    return j;
  }
  return -1;
}

/** Longest link text / URL we look for; keeps "[[[[…" input linear. */
const MAX_LINK_SCAN = 1000;

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  // Once a delimiter has no closer from position p, it has none from any later position either:
  // remembering that keeps "*a *a *a …" linear instead of quadratic.
  const noCloseFrom: Record<string, number> = {};
  let i = 0;
  while (i < s.length) {
    const c = s[i];

    if (c === "\\" && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      pushText(out, s[i + 1]);
      i += 2;
      continue;
    }

    if (c === "\n") {
      // Two trailing spaces (or a backslash) before a newline = hard break; otherwise a space.
      const last = out[out.length - 1];
      if (last?.type === "text" && last.value.endsWith("  ")) {
        last.value = trimTrailingSpaces(last.value);
        out.push({ type: "br" });
      } else pushText(out, " ");
      i++;
      continue;
    }

    if (c === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i) {
        out.push({ type: "code", value: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    if ((c === "*" || c === "_") && depth < MAX_DEPTH) {
      const dbl = s[i + 1] === c;
      const delim = dbl ? c + c : c;
      const openOk = !/\s/.test(s[i + delim.length] ?? " ") && !(c === "_" && isWordChar(s[i - 1]));
      if (openOk) {
        const known = noCloseFrom[delim];
        const close = known !== undefined && i >= known ? -1 : findClose(s, delim, i + delim.length);
        if (close < 0) noCloseFrom[delim] = i;
        if (close > 0) {
          const inner = parseInline(s.slice(i + delim.length, close), depth + 1);
          out.push(dbl ? { type: "strong", children: inner } : { type: "em", children: inner });
          i = close + delim.length;
          continue;
        }
      }
    }

    if (c === "[" && depth < MAX_DEPTH) {
      const m = matchLink(s, i);
      if (m) {
        const children = parseInline(m.text, depth + 1);
        const href = safeHref(m.url);
        if (href) out.push({ type: "link", href, children });
        else out.push(...children);
        i = m.end;
        continue;
      }
    }

    pushText(out, c);
    i++;
  }
  return out;
}

function matchLink(s: string, start: number): { text: string; url: string; end: number } | null {
  let depth = 0;
  const end = Math.min(s.length, start + MAX_LINK_SCAN);
  for (let j = start; j < end; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "[") depth++;
    else if (s[j] === "]" && --depth === 0) {
      if (s[j + 1] !== "(") return null;
      // Balanced parentheses, so "(https://x.id/a_(b))" keeps its inner ")".
      let close = -1;
      for (let k = j + 2, open = 1; k < Math.min(s.length, j + MAX_LINK_SCAN); k++) {
        if (s[k] === "(") open++;
        else if (s[k] === ")" && --open === 0) {
          close = k;
          break;
        }
      }
      if (close < 0) return null;
      const url = s.slice(j + 2, close).trim().split(/\s+/)[0] ?? "";
      return { text: s.slice(start + 1, j), url, end: close + 1 };
    }
  }
  return null;
}

/** Plain text of an inline tree (for previews, titles, search). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => (n.type === "text" || n.type === "code" ? n.value : n.type === "br" ? " " : inlineText(n.children)))
    .join("");
}

/** Escape text coming from the database before putting it into generated Markdown. */
export function mdEscape(s: string): string {
  return s.replace(/([\\`*_[\]|<>#])/g, "\\$1").replace(/\r?\n+/g, " ");
}

/** True when a table cell is a number-ish value (right-align + tabular numerals). */
export function isNumericCell(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 24 && /^[-+−±~]?\s?(Rp\s?)?[\d.,]+\s?(%|T|M|rb|jt|pp|x)?$/.test(t);
}
