"use client";

import { ProfilView } from "@/components/admin/views/ProfilView";
import { OlrAdminActions } from "@/components/olr/admin/OlrAdminActions";
import { revive } from "@/components/olr/admin/revive";
import type { ProfilData } from "@/lib/admin/pages";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useOlr } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrProfil } from "@/lib/olr/types";

// OLR build: /profil from GET /api/olr/profil; the same view and forms as the server page.
export default function ProfilPage() {
  const q = useOlr<OlrProfil>(olrApi.profil());
  if (q.data === undefined) return <PageSkeleton />;
  return (
    <OlrAdminActions>
      <ProfilView {...revive<ProfilData>(q.data)} />
    </OlrAdminActions>
  );
}
