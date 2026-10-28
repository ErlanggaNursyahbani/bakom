"use client";

import { KesehatanView } from "@/components/admin/views/KesehatanView";
import { revive } from "@/components/olr/admin/revive";
import type { KesehatanData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrAdminKesehatan } from "@/lib/olr/types";

// OLR build: /admin/kesehatan from GET /api/olr/admin/kesehatan; the same view as the server page.
export default function AdminKesehatanPage() {
  const q = useOlr<OlrAdminKesehatan>("/api/olr/admin/kesehatan");
  if (q.data === undefined) return <PageSkeleton />;
  return <KesehatanView {...revive<KesehatanData>(q.data)} />;
}
