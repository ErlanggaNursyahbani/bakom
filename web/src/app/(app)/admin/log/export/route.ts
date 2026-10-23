import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { can, getApiUser } from "@/lib/auth";
import { fmtDateTime, todayWib } from "@/lib/format";
import { AUDIT_CSV_HEADER, AUDIT_EXPORT_MAX, csvRow, parseAuditFilter } from "@/lib/admin/audit-filter";
import { auditExportRows } from "@/lib/queries/admin";

/** GET /admin/log/export?<same filters as /admin/log> -> CSV (lihat_log_audit + ekspor_csv, audited). */
export async function GET(request: NextRequest) {
  const user = await getApiUser({ capability: "lihat_log_audit" });
  if (!user || !can(user, "ekspor_csv")) return new NextResponse("Tidak ditemukan", { status: 404 });

  const filter = parseAuditFilter(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await auditExportRows(filter);
  const truncated = rows.length > AUDIT_EXPORT_MAX;
  const out = truncated ? rows.slice(0, AUDIT_EXPORT_MAX) : rows;

  let body = `﻿${csvRow(AUDIT_CSV_HEADER)}`; // BOM so Excel reads UTF-8
  for (const r of out) {
    body += csvRow([
      r.id,
      r.ts,
      fmtDateTime(r.ts),
      r.actorEmail ?? "sistem",
      r.action,
      r.targetType,
      r.targetId,
      r.ip,
      r.meta,
      r.prevHash,
      r.hash,
    ]);
  }

  const filters = { ...filter, page: undefined };
  await writeAudit({
    actorId: user.id,
    action: "audit.export",
    targetType: "audit_log",
    meta: { filters, rows: out.length, truncated },
  });

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="log-audit-${todayWib()}.csv"`,
      "Cache-Control": "no-store",
      "X-Rows-Truncated": String(truncated),
    },
  });
}
