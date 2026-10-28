"use client";

import { useSearchParams } from "next/navigation";
import { PenggunaView } from "@/components/admin/views/PenggunaView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { PenggunaData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrAdminPengguna } from "@/lib/olr/types";

// OLR build: /admin/pengguna from GET /api/olr/admin/pengguna?item=; status/search/sort filter the loaded list here.
export default function AdminPenggunaPage() {
  const sp = useSearchParams();
  const item = sp.get("item");
  const q = useOlr<OlrAdminPengguna>(`/api/olr/admin/pengguna${item ? `?item=${encodeURIComponent(item)}` : ""}`);
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <PenggunaView {...revive<PenggunaData>(q.data)} sp={Object.fromEntries(sp)} />
    </OlrAdminActions>
  );
}
