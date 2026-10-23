import type { Metadata } from "next";
import {
  BlufCard,
  EmptyState,
  Reveal,
  SourcePending,
  StatusChip,
} from "@/components/ui";
import { Matrix, type MatrixFilters } from "@/components/org/Matrix";
import { OrgTree, UnitsSection, WorkFlow } from "@/components/org/OrgStructure";
import { can, requireUser } from "@/lib/auth";
import { fmtDate, fmtDateLong, fmtNumber } from "@/lib/format";
import { isSource, isStatus, type OrgItem } from "@/lib/org/rules";
import {
  DEPUTI,
  UNITS,
  UNIT_KEYS,
  isUnitKey,
  type UnitKey,
} from "@/lib/org/units";
import { first, type SearchParams } from "@/lib/page";
import { listEditionDays } from "@/lib/queries/editions";
import { orgMatrix, type OrgMatrix } from "@/lib/queries/org";
import { selectedEdition } from "@/lib/range";

export const metadata: Metadata = { title: "Organisasi Deputi I" };

/** Date-selection params kept by every link and the filter form. */
const RANGE_PARAMS = ["d", "r", "from", "to"];

function parseFilters(
  sp: Record<string, string | string[] | undefined>,
): MatrixFilters {
  const unit = first(sp.unit);
  const asal = first(sp.asal);
  const status = first(sp.status);
  return {
    unit: isUnitKey(unit) ? unit : null,
    asal: isSource(asal) ? asal : null,
    status: isStatus(status) ? status : null,
    q: (first(sp.q) ?? "").trim().slice(0, 100),
  };
}

function applyFilters(items: OrgItem[], f: MatrixFilters): OrgItem[] {
  const q = f.q.toLowerCase();
  return items.filter(
    (i) =>
      (!f.unit || i.pic === f.unit) &&
      (!f.asal || i.source === f.asal) &&
      (!f.status || i.status === f.status) &&
      (!q ||
        `${i.what} ${i.isu ?? ""} ${i.informed ?? ""}`
          .toLowerCase()
          .includes(q)),
  );
}

function provenanceOf({ date, sources }: OrgMatrix): string {
  const src = (label: string, d: string | null) =>
    `${label}: ${d ? `edisi ${fmtDate(d)}` : "belum ada data kurasi"}`;
  return [
    `Turunan otomatis per edisi ${fmtDate(date)}`,
    src("Arahan", sources.arahan),
    src("pernyataan K/L", sources.kl),
    src("program", sources.program),
    "pemetaan unit = kata kunci scope PDF; bukan disposisi resmi.",
  ].join(" · ");
}

export default async function OrgPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [user, sp, days] = await Promise.all([
    requireUser(),
    searchParams,
    listEditionDays(),
  ]);
  const date = selectedEdition(
    sp,
    days.map((d) => d.date),
  );
  if (!date)
    return (
      <EmptyState
        title="Belum ada edisi"
        description="Matriks penugasan tampil setelah edisi pertama masuk."
      />
    );

  const matrix = await orgMatrix(date);
  const filters = parseFilters(sp);
  const items = applyFilters(matrix.items, filters);
  const now = new Date();

  const keep = Object.fromEntries(
    RANGE_PARAMS.flatMap((k) => (first(sp[k]) ? [[k, first(sp[k])!]] : [])),
  );
  const href = (patch: Record<string, string | null>, hash?: string) => {
    const q = new URLSearchParams(keep);
    for (const [k, v] of Object.entries({
      unit: filters.unit,
      asal: filters.asal,
      status: filters.status,
      q: filters.q || null,
      ...patch,
    }))
      if (v) q.set(k, v);
    const qs = q.toString();
    return `/org${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
  };
  const unitHref = (unit: UnitKey | null) => href({ unit }, "matriks");

  const openItems = matrix.items.filter((i) => i.status !== "selesai");
  const openByUnit = Object.fromEntries(
    UNIT_KEYS.map((k) => [k, openItems.filter((i) => i.pic === k).length]),
  ) as Record<UnitKey, number>;
  const busiest = [...UNITS].sort(
    (a, b) => openByUnit[b.key] - openByUnit[a.key],
  )[0];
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
        eyebrow={`${fmtDateLong(date)} · ${DEPUTI.title} · ${DEPUTI.bidang}`}
        title={title}
        status={{
          label: "Aksi terbuka",
          value: fmtNumber(openItems.length),
          tone: overdue ? "negative" : "accent",
          chip: overdue ? (
            <StatusChip tone="negative">
              {fmtNumber(overdue)} lewat tenggat
            </StatusChip>
          ) : undefined,
        }}
      >
        Divisi ini tidak memproduksi konten harian. Ia memastikan semua konten
        berjalan ke arah yang sama: setiap Arahan, pernyataan K/L yang perlu
        diselaraskan, program Siaga dan output laporan punya unit penanggung
        jawab dan tenggat.
      </BlufCard>

      <Reveal>
        <OrgTree
          open={openItems.length}
          openByUnit={openByUnit}
          active={filters.unit}
          hrefFor={unitHref}
        />
      </Reveal>

      <Matrix
        all={matrix.items}
        items={items}
        filters={filters}
        href={href}
        keep={keep}
        now={now}
        canStatus={can(user, "ubah_status_aksi")}
        canAssign={can(user, "tugaskan_aksi")}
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
