"use client";

import { useSearchParams } from "next/navigation";
import { LogView } from "@/components/admin/views/LogView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { LogData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrAdminLog } from "@/lib/olr/types";

// OLR build: /admin/log from GET /api/olr/admin/log?<filters>; the same view as the server page, CSV via /api.
export default function AdminLogPage() {
  const qs = useSearchParams().toString();
  const q = useOlr<OlrAdminLog>(`/api/olr/admin/log${qs ? `?${qs}` : ""}`);
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <LogView {...revive<LogData>(q.data)} exportPath="/api/olr/admin/log/export" />
    </OlrAdminActions>
  );
}
