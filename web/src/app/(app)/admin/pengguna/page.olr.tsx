"use client";

import { useSearchParams } from "next/navigation";
import { PenggunaView } from "@/components/admin/views/PenggunaView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { PenggunaData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrAdminPengguna } from "@/lib/olr/types";

// OLR build: /admin/pengguna from GET /api/olr/admin/pengguna?item=; status/search/sort filter the loaded list here.
export default function AdminPenggunaPage() {
  const sp = useSearchParams();
  const item = sp.get("item");
  const q = useOlr<OlrAdminPengguna>(olrApi.adminPengguna(sp));
  // loadPengguna's auditView("/admin/pengguna", { item? }) on every render.
  const cur = q.isStale ? undefined : q.data;
  const selected = item && cur?.users.some((u) => u.id === item) ? item : null;
  useOlrAuditView(cur ? "/admin/pengguna" : null, selected ? { item: selected } : {}, sp.toString());
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <PenggunaView {...revive<PenggunaData>(q.data)} sp={Object.fromEntries(sp)} />
    </OlrAdminActions>
  );
}
