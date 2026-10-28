"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { BlufCard, EmptyState, Reveal, SourcePending, StatusChip } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { apiPath } from "@/components/olr/kl/client";
import { Matrix, type MatrixFilters } from "@/components/org/Matrix";
import { OrgActionsContext, type OrgActions } from "@/components/org/OrgActions";
import { OrgTree, UnitsSection, WorkFlow } from "@/components/org/OrgStructure";
import { fmtDate, fmtDateLong, fmtNumber } from "@/lib/format";
import { olrPost } from "@/lib/olr/client/olrPost";
import { invalidateOlr, useOlr } from "@/lib/olr/client/useOlr";
import type { OlrOrg, OlrOrgActionResult, OlrOrgPage } from "@/lib/olr/types";
import { isSource, isStatus, type OrgItem } from "@/lib/org/rules";
import { DEPUTI, UNITS, UNIT_KEYS, isUnitKey, type UnitKey } from "@/lib/org/units";
import type { OrgMatrix } from "@/lib/queries/org";

// OLR build: Organisasi Deputi I rendered in the browser from one GET /api/olr/org call (the edition's whole matrix;
// filters apply here). Same sections as (app)/org/page.tsx; Tugaskan and status changes POST to
// /api/olr/actions/org-assign and org-status (OrgActionsContext), then the payload is refetched.

const RANGE_PARAMS = ["d", "r", "from", "to"];

/** Network failures and 403s come back as the action's `{ ok: false, error }` shape, which the components toast. */
async function post(path: string, body: unknown): Promise<OlrOrgActionResult> {
  try {
    return await olrPost<OlrOrgActionResult>(path, body);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const ACTIONS: OrgActions = {
  assign: (input) => post("/api/olr/actions/org-assign", input),
  setStatus: (input) => post("/api/olr/actions/org-status", input),
  refresh: () => invalidateOlr("/api/olr/org"),
};

function parseFilters(sp: URLSearchParams): MatrixFilters {
  const unit = sp.get("unit") ?? undefined;
  const asal = sp.get("asal") ?? undefined;
  const status = sp.get("status") ?? undefined;
  return {
    unit: isUnitKey(unit) ? unit : null,
    asal: isSource(asal) ? asal : null,
    status: isStatus(status) ? status : null,
    q: (sp.get("q") ?? "").trim().slice(0, 100),
  };
}

function applyFilters(items: OrgItem[], f: MatrixFilters): OrgItem[] {
  const q = f.q.toLowerCase();
  return items.filter(
    (i) =>
      (!f.unit || i.pic === f.unit) &&
      (!f.asal || i.source === f.asal) &&
      (!f.status || i.status === f.status) &&
      (!q || `${i.what} ${i.isu ?? ""} ${i.informed ?? ""}`.toLowerCase().includes(q)),
  );
}

function provenanceOf({ date, sources }: OrgMatrix): string {
  const src = (label: string, d: string | null) => `${label}: ${d ? `edisi ${fmtDate(d)}` : "belum ada data kurasi"}`;
  return [
    `Turunan otomatis per edisi ${fmtDate(date)}`,
    src("Arahan", sources.arahan),
    src("pernyataan K/L", sources.kl),
    src("program", sources.program),
    "pemetaan unit = kata kunci scope PDF; bukan disposisi resmi.",
  ].join(" · ");
}

function Org({ page, sp }: { page: OlrOrgPage; sp: URLSearchParams }) {
  // JSON carries due dates as ISO strings: back to Dates for the overdue checks.
  const matrix = useMemo(() => ({ ...page.matrix, items: page.matrix.items.map((i) => ({ ...i, dueAt: new Date(i.dueAt) })) }), [page.matrix]);
  const filters = parseFilters(sp);
  const items = applyFilters(matrix.items, filters);
  const now = new Date();

  const keep = Object.fromEntries(RANGE_PARAMS.flatMap((k) => (sp.get(k) ? [[k, sp.get(k)!]] : [])));
  const href = (patch: Record<string, string | null>, hash?: string) => {
    const q = new URLSearchParams(keep);
    for (const [k, v] of Object.entries({ unit: filters.unit, asal: filters.asal, status: filters.status, q: filters.q || null, ...patch })) if (v) q.set(k, v);
    const qs = q.toString();
    return `/org${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
  };
  const unitHref = (unit: UnitKey | null) => href({ unit }, "matriks");

  const openItems = matrix.items.filter((i) => i.status !== "selesai");
  const openByUnit = Object.fromEntries(UNIT_KEYS.map((k) => [k, openItems.filter((i) => i.pic === k).length])) as Record<UnitKey, number>;
  const busiest = [...UNITS].sort((a, b) => openByUnit[b.key] - openByUnit[a.key])[0];
  const overdue = openItems.filter((i) => i.dueAt < now).length;
  const title =
    openItems.length === 0
      ? matrix.items.length
        ? "Semua aksi edisi ini sudah selesai."
        : "Belum ada aksi untuk edisi ini."
      : `${fmtNumber(openItems.length)} aksi terbuka; ${busiest.short} memegang paling banyak (${fmtNumber(openByUnit[busiest.key])}).`;

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`${fmtDateLong(matrix.date)} · ${DEPUTI.title} · ${DEPUTI.bidang}`}
        title={title}
        status={{
          label: "Aksi terbuka",
          value: fmtNumber(openItems.length),
          tone: overdue ? "negative" : "accent",
          chip: overdue ? <StatusChip tone="negative">{fmtNumber(overdue)} lewat tenggat</StatusChip> : undefined,
        }}
      >
        Divisi ini tidak memproduksi konten harian. Ia memastikan semua konten berjalan ke arah yang sama: setiap Arahan, pernyataan K/L yang
        perlu diselaraskan, program Siaga dan output laporan punya unit penanggung jawab dan tenggat.
      </BlufCard>

      <Reveal>
        <OrgTree open={openItems.length} openByUnit={openByUnit} active={filters.unit} hrefFor={unitHref} />
      </Reveal>

      <Matrix
        all={matrix.items}
        items={items}
        filters={filters}
        href={href}
        keep={keep}
        now={now}
        canStatus={page.canStatus}
        canAssign={page.canAssign}
        provenance={provenanceOf(matrix)}
        pending={
          <SourcePending
            what="Aksi dari risiko aktor kontra"
            note="Belum ada data aktor dengan skor risiko dan sikap; baris aktor masuk ke matriks setelah sumbernya terhubung."
          />
        }
      />

      <UnitsSection openByUnit={openByUnit} hrefFor={unitHref} />

      <WorkFlow />
    </div>
  );
}

export default function OrgPage() {
  const sp = useSearchParams();
  const q = useOlr<OlrOrg>(apiPath("/api/olr/org", sp));
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const page = q.data.page as OlrOrgPage | null;
  return (
    <OrgActionsContext.Provider value={ACTIONS}>
      <div className={q.loading ? "opacity-60 transition-opacity" : undefined}>
        {page ? <Org page={page} sp={sp} /> : <EmptyState title="Belum ada edisi" description="Matriks penugasan tampil setelah edisi pertama masuk." />}
      </div>
    </OrgActionsContext.Provider>
  );
}
