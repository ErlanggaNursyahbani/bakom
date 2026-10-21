/**
 * Chrome's PDF footer template (rendered in the page margin on every page). Pure.
 * `pageNumber` / `totalPages` spans are filled in by Chrome. All values are HTML-escaped.
 */

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export interface FooterInput {
  product: string;
  /** Already formatted, e.g. "20 Okt 2026, 07.30 WIB" or "—". */
  dataAsOf: string;
  email: string;
  /** Already formatted download time (WIB). */
  downloadedAt: string;
  downloadId: string;
}

export function footerTemplate(f: FooterInput): string {
  const e = escapeHtml;
  // Footer templates don't load web fonts or page CSS: inline styles + system font, ≥ 9pt (12px).
  return `<div style="width:100%;padding:0 16mm;font-family:Helvetica,Arial,sans-serif;font-size:9pt;line-height:1.35;color:#46546a;">
<div style="display:flex;justify-content:space-between;gap:8px;border-top:0.5pt solid #b8912f;padding-top:4px;">
<span>BAKOM RI · Kedeputian I · ${e(f.product)} · Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span> · Data per ${e(f.dataAsOf)}</span>
</div>
<div style="color:#5b6878;">Diunduh oleh ${e(f.email)} · ${e(f.downloadedAt)} · ID ${e(f.downloadId)}</div>
</div>`;
}
