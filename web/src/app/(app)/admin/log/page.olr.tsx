"use client";

import { useSearchParams } from "next/navigation";
import { LogView } from "@/components/admin/views/LogView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { LogData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrAdminLog } from "@/lib/olr/types";

// OLR build: /admin/log from GET /api/olr/admin/log?<filters>; the same view as the server page, CSV via /api.
export default function AdminLogPage() {
  const sp = useSearchParams();
  const q = useOlr<OlrAdminLog>(olrApi.adminLog(sp));
  // loadLog's auditView("/admin/log", { filters, page, item? }) on every render.
  const cur = q.isStale ? undefined : q.data;
  const { actor = null, action = null, from = null, to = null, target = null } = cur?.filter ?? {};
  const filters = { actor, action, from, to, target }; // loadLog's { ...filter, page: undefined }
  useOlrAuditView(cur ? "/admin/log" : null, { filters, page: cur?.info.page ?? null, ...(cur?.selected ? { item: cur.selected.id } : {}) }, sp.toString());
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <LogView {...revive<LogData>(q.data)} exportPath="/api/olr/admin/log/export" />
    </OlrAdminActions>
  );
}
