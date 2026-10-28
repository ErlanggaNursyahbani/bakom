"use client";

import { PanduanView } from "@/components/admin/views/PanduanView";
import { revive } from "@/components/olr/admin/revive";
import type { PanduanData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrPanduan } from "@/lib/olr/types";

// OLR build: /panduan (Knowledge Management) from GET /api/olr/panduan; the same view as the server page.
export default function PanduanPage() {
  const q = useOlr<OlrPanduan>(olrApi.panduan());
  if (q.data === undefined) return <PageSkeleton />;
  return <PanduanView {...revive<PanduanData>(q.data)} />;
}
