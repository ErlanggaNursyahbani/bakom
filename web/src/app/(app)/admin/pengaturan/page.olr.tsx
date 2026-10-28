"use client";

import { PengaturanView } from "@/components/admin/views/PengaturanView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { PengaturanData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrAdminPengaturan } from "@/lib/olr/types";

// OLR build: /admin/pengaturan from GET /api/olr/admin/pengaturan; the same view and forms as the server page.
export default function AdminPengaturanPage() {
  const q = useOlr<OlrAdminPengaturan>("/api/olr/admin/pengaturan");
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <PengaturanView {...revive<PengaturanData>(q.data)} />
    </OlrAdminActions>
  );
}
