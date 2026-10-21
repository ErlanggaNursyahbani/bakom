import { createElement, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { inlineText, isNumericCell, parseMarkdown, type Block, type Inline } from "@/lib/reports/markdown";

/**
 * Renders brief Markdown as React elements (never as an HTML string), so raw HTML in the source is
 * shown as text. Works in server and client components.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  const blocks = parseMarkdown(source);
  if (blocks.length === 0) return <p className="text-sm text-fg-subtle italic">Bagian ini masih kosong.</p>;
  return <div className={cn("md-body flex flex-col gap-3 text-base text-fg", className)}>{blocks.map(renderBlock)}</div>;
}

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "text":
        return n.value;
      case "strong":
        return <strong key={i} className="font-bold">{renderInline(n.children)}</strong>;
      case "em":
        return <em key={i}>{renderInline(n.children)}</em>;
      case "code":
        return <code key={i} className="num rounded-[var(--radius-sm)] bg-sunken px-1 text-sm">{n.value}</code>;
      case "br":
        return <br key={i} />;
      case "link": {
        const external = /^(https?:|mailto:)/i.test(n.href);
        return (
          <a
            key={i}
            href={n.href}
            className="font-semibold text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg"
            {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}
          >
            {renderInline(n.children)}
          </a>
        );
      }
    }
  });
}

const HEADING_CLASS = ["", "text-md font-bold", "text-base font-bold", "text-base font-bold", "text-sm font-bold", "text-sm font-bold"];

function renderBlock(b: Block, i: number): ReactNode {
  switch (b.type) {
    case "heading": {
      // Sections are h2 in the page; headings inside a section start at h3.
      const level = Math.min(Math.max(b.level, 3), 6);
      return createElement(`h${level}`, { key: i, className: cn("mt-2 text-fg", HEADING_CLASS[level - 1]) }, renderInline(b.children));
    }
    case "paragraph":
      return <p key={i} className="max-w-[72ch] leading-relaxed">{renderInline(b.children)}</p>;
    case "hr":
      return <hr key={i} className="border-line" />;
    case "code":
      return (
        <pre key={i} className="num overflow-x-auto rounded-[var(--radius-sm)] bg-sunken p-3 text-sm">
          {b.value}
        </pre>
      );
    case "blockquote":
      return (
        <blockquote key={i} className="rounded-[var(--radius-sm)] bg-surface-2 px-4 py-3 text-fg-muted">
          {b.children.map(renderBlock)}
        </blockquote>
      );
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag
          key={i}
          start={b.ordered && b.start !== 1 ? b.start : undefined}
          className={cn("flex max-w-[72ch] flex-col gap-1.5 pl-6", b.ordered ? "list-decimal" : "list-disc", "marker:text-fg-subtle")}
        >
          {b.items.map((item, j) => (
            <li key={j} className="pl-1 leading-relaxed">
              {item.length === 1 && item[0].type === "paragraph" ? renderInline(item[0].children) : item.map(renderBlock)}
            </li>
          ))}
        </Tag>
      );
    }
    case "table": {
      const numeric = b.head.map((_, c) => b.rows.length > 0 && b.rows.every((r) => !inlineText(r[c]).trim() || isNumericCell(inlineText(r[c]))));
      const align = (c: number) => (b.align[c] === "right" || (!b.align[c] && numeric[c]) ? "text-right" : b.align[c] === "center" ? "text-center" : "text-left");
      return (
        // Focusable scroll region so keyboard users can scroll a wide table (axe: scrollable-region-focusable).
        <div
          key={i}
          tabIndex={0}
          role="region"
          aria-label={`Tabel: ${b.head.map((h) => inlineText(h)).filter(Boolean).join(", ").slice(0, 80) || "isi brief"}`}
          className="overflow-x-auto rounded-[var(--radius-sm)] border border-line"
        >
          <table className="w-full border-collapse text-sm">
            <thead className="bg-sunken">
              <tr>
                {b.head.map((h, c) => (
                  <th key={c} scope="col" className={cn("px-3 py-2 font-semibold text-fg-muted", align(c))}>
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-line">
                  {r.map((cell, c) => (
                    <td key={c} className={cn("px-3 py-2 align-top", align(c), numeric[c] && "num")}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}
