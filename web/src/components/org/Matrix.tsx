import Link from "next/link";
import type { ReactNode } from "react";
import { ListChecks, SearchX } from "lucide-react";
import { Button, Chip, EmptyState, SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import {
  SLA_LABEL,
  SOURCE_LABEL,
  SOURCES,
  STATUSES,
  STATUS_LABEL,
  type OrgItem,
  type OrgSource,
  type OrgStatus,
} from "@/lib/org/rules";
import { DEPUTI, UNITS, unitOf, type UnitKey } from "@/lib/org/units";
import { AssignDrawerButton } from "./AssignDrawer";
import { fieldCls } from "./field";
import { UnitDot } from "./OrgStructure";
import { StatusSelect } from "./StatusSelect";

export interface MatrixFilters {
  unit: UnitKey | null;
  asal: OrgSource | null;
  status: OrgStatus | null;
  q: string;
}

/** Link to /org with some params changed (null removes one); keeps the date selection and other filters. */
export type HrefPatch = (
  patch: Record<string, string | null>,
  hash?: string,
) => string;

/** RACI letter badge. */
function Raci({
  letter,
  title,
}: {
  letter: "R" | "A" | "C" | "I";
  title: string;
}) {
  return (
    <abbr
      title={title}
      className="num inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-line-strong bg-sunken text-xs font-bold text-fg-muted no-underline"
    >
      {letter}
    </abbr>
  );
}

function UnitTag({ unit, raci }: { unit: UnitKey; raci: "R" | "C" }) {
  const u = unitOf(unit);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-fg">
      <Raci letter={raci} title={raci === "R" ? "Responsible" : "Consulted"} />
      <UnitDot unit={u} />
      <span className="min-w-0">{u.short}</span>
    </span>
  );
}

const MOBILE_LABEL = "label-caps mb-1 block md:hidden";

function Row({
  item,
  n,
  now,
  canStatus,
  canAssign,
}: {
  item: OrgItem;
  n: number;
  now: Date;
  canStatus: boolean;
  canAssign: boolean;
}) {
  const overdue = item.status !== "selesai" && item.dueAt < now;
  return (
    <tr className="grid grid-cols-2 gap-x-3 gap-y-3 border-b border-line px-4 py-4 last:border-b-0 md:table-row md:p-0 md:hover:bg-accent-soft/40">
      <td className="hidden md:table-cell md:py-3.5 md:pr-2 md:pl-4 md:align-top">
        <span className="num text-sm text-fg-subtle">{n}</span>
      </td>
      <td className="col-span-2 md:py-3.5 md:pr-4 md:align-top">
        <p className="text-base text-pretty text-fg">{item.what}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-subtle">
          <Chip tone="blue">{SOURCE_LABEL[item.source]}</Chip>
          {item.isu && <span className="text-fg-muted">{item.isu}</span>}
          <span className="inline-flex items-center gap-1">
            <Raci letter="I" title="Informed" />
            {item.informed ?? "—"}
          </span>
        </p>
      </td>
      <td className="min-w-0 md:py-3.5 md:pr-4 md:align-top">
        <span className={MOBILE_LABEL}>PIC</span>
        <UnitTag unit={item.pic} raci="R" />
        <span className="mt-1 flex items-center gap-1.5 text-xs text-fg-subtle">
          <Raci letter="A" title="Accountable" /> {DEPUTI.title}
        </span>
        {item.auto ? (
          <span className="mt-1 block text-xs text-fg-subtle">
            Usulan otomatis
          </span>
        ) : (
          <Chip tone="accent" className="mt-1.5">
            Ditugaskan
          </Chip>
        )}
      </td>
      <td className="min-w-0 md:py-3.5 md:pr-4 md:align-top">
        <span className={MOBILE_LABEL}>Pendukung</span>
        {item.support.length ? (
          <span className="flex flex-col gap-1">
            {item.support.map((s) => (
              <UnitTag key={s} unit={s} raci="C" />
            ))}
          </span>
        ) : (
          <span className="text-sm text-fg-subtle">—</span>
        )}
      </td>
      <td className="min-w-0 md:py-3.5 md:pr-4 md:align-top">
        <span className={MOBILE_LABEL}>Tenggat</span>
        <span className="num block text-sm font-bold text-fg">
          {fmtDate(item.dueAt, "d MMM, HH.mm")} WIB
        </span>
        <span className="block text-xs text-fg-subtle">
          {item.whenText ? `${item.whenText} · ` : ""}SLA{" "}
          {SLA_LABEL[item.priority]}
        </span>
        {overdue && (
          <span className="mt-0.5 block text-xs font-semibold text-negative-fg">
            Lewat tenggat
          </span>
        )}
      </td>
      <td className="min-w-0 md:py-3.5 md:pr-4 md:align-top">
        <span className={MOBILE_LABEL}>Status</span>
        <span className="flex flex-wrap items-center gap-2">
          <StatusSelect
            key={item.status}
            editionDate={item.editionDate}
            source={item.source}
            sourceRef={item.sourceRef}
            status={item.status}
            canEdit={canStatus}
            label={`Status aksi ${n}`}
          />
          {canAssign && (
            <AssignDrawerButton
              key={item.auto ? "auto" : item.pic}
              editionDate={item.editionDate}
              source={item.source}
              sourceRef={item.sourceRef}
              what={item.what}
              informed={item.informed}
              whenText={item.whenText}
              priority={item.priority}
              isu={item.isu}
              assignedUnit={item.auto ? null : item.pic}
              canAssign
            />
          )}
        </span>
      </td>
    </tr>
  );
}

/** Assignment & follow-up matrix: summary, filters (URL), RACI rows, legend. */
export function Matrix({
  all,
  items,
  filters,
  href,
  keep,
  now,
  canStatus,
  canAssign,
  provenance,
  pending,
}: {
  all: OrgItem[];
  items: OrgItem[];
  filters: MatrixFilters;
  href: HrefPatch;
  /** Params the GET form must keep (the date selection). */
  keep: Record<string, string>;
  now: Date;
  canStatus: boolean;
  canAssign: boolean;
  provenance: string;
  /** Sources with no data yet (SourcePending), under the legend. */
  pending?: ReactNode;
}) {
  const count = (s: OrgStatus) => all.filter((i) => i.status === s).length;
  const overdue = all.filter(
    (i) => i.status !== "selesai" && i.dueAt < now,
  ).length;
  const filtered = filters.unit || filters.asal || filters.status || filters.q;
  const stats: [string, number, string][] = [
    ["Aksi", all.length, "text-fg"],
    ["Baru", count("baru"), "text-fg"],
    ["Dikerjakan", count("dikerjakan"), "text-gold-fg"],
    ["Selesai", count("selesai"), "text-positive-fg"],
    ["Ditugaskan manual", all.filter((i) => !i.auto).length, "text-accent-fg"],
    ["Lewat tenggat", overdue, overdue ? "text-negative-fg" : "text-fg"],
  ];

  return (
    <SectionPanel
      title="Matriks penugasan & follow-up"
      description="Setiap aksi dari dashboard dipetakan ke unit sesuai scope PDF. Status dan penugasan tersimpan di server dan tercatat di log audit."
      padded={false}
      className="scroll-mt-24"
    >
      <div
        id="matriks"
        className="scroll-mt-24 space-y-4 px-4 pb-4 md:px-5 md:pb-5"
      >
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-md)] border border-line bg-line sm:grid-cols-6">
          {stats.map(([label, value, tone]) => (
            <div key={label} className="bg-surface px-3 py-2.5">
              <dt className="text-xs text-fg-subtle">{label}</dt>
              <dd className={cn("num text-xl font-bold", tone)}>
                {fmtNumber(value)}
              </dd>
            </div>
          ))}
        </dl>

        <form
          method="get"
          action="/org#matriks"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]"
        >
          {Object.entries(keep).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          {filters.status && (
            <input type="hidden" name="status" value={filters.status} />
          )}
          <div>
            <label
              htmlFor="of-unit"
              className="mb-1 block text-xs font-semibold text-fg-muted"
            >
              Unit (PIC)
            </label>
            <select
              id="of-unit"
              name="unit"
              defaultValue={filters.unit ?? ""}
              className={fieldCls}
            >
              <option value="">Semua unit</option>
              {UNITS.map((u) => (
                <option key={u.key} value={u.key}>
                  Unit {u.no} · {u.short}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="of-asal"
              className="mb-1 block text-xs font-semibold text-fg-muted"
            >
              Asal
            </label>
            <select
              id="of-asal"
              name="asal"
              defaultValue={filters.asal ?? ""}
              className={fieldCls}
            >
              <option value="">Semua modul</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="of-q"
              className="mb-1 block text-xs font-semibold text-fg-muted"
            >
              Cari aksi / isu
            </label>
            <input
              id="of-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              maxLength={100}
              placeholder="mis. BBM, Kemenhut"
              className={fieldCls}
            />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" variant="secondary">
              Terapkan
            </Button>
            {filtered && (
              <Link
                href={href(
                  { unit: null, asal: null, status: null, q: null },
                  "matriks",
                )}
                className="inline-flex h-10 items-center px-2 text-sm font-semibold text-accent-fg hover:underline"
              >
                Reset
              </Link>
            )}
          </div>
        </form>

        <nav aria-label="Saring status" className="flex flex-wrap gap-2">
          {([null, ...STATUSES] as (OrgStatus | null)[]).map((s) => {
            const on = filters.status === s;
            return (
              <Link
                key={s ?? "all"}
                href={href({ status: s }, "matriks")}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 font-display text-sm font-extrabold transition-colors duration-[var(--dur-fast)]",
                  on
                    ? "border-accent-line bg-accent-soft text-accent-fg shadow-[var(--glow)]"
                    : "border-line-strong text-fg-muted hover:border-accent-line hover:text-fg",
                )}
              >
                {s ? STATUS_LABEL[s] : "Semua status"}
                <span className="num text-xs">
                  {fmtNumber(s ? count(s) : all.length)}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {all.length === 0 ? (
        <EmptyState
          className="mx-4 mb-4 md:mx-5"
          title="Belum ada aksi untuk edisi ini"
          description="Pilih tanggal yang memiliki data edisi."
          icon={<ListChecks aria-hidden />}
        />
      ) : items.length === 0 ? (
        <EmptyState
          className="mx-4 mb-4 md:mx-5"
          title="Tidak ada aksi sesuai filter"
          description="Ubah atau reset filter unit, asal, status dan pencarian."
          icon={<SearchX aria-hidden />}
          action={
            <Link
              href={href(
                { unit: null, asal: null, status: null, q: null },
                "matriks",
              )}
              className="text-sm font-semibold text-accent-fg hover:underline"
            >
              Reset filter
            </Link>
          }
        />
      ) : (
        <table className="block w-full border-t border-line md:table">
          <caption className="sr-only">
            Matriks penugasan aksi: aksi, PIC, pendukung, tenggat, status
          </caption>
          <thead className="hidden md:table-header-group">
            <tr className="label-caps border-b border-line-strong text-left [&>th]:py-2.5 [&>th]:pr-4 [&>th]:font-extrabold">
              <th scope="col" className="w-10 pl-4">
                #
              </th>
              <th scope="col">Aksi (apa)</th>
              <th scope="col" className="w-48">
                PIC · R
              </th>
              <th scope="col" className="w-48">
                Pendukung · C
              </th>
              <th scope="col" className="w-40">
                Tenggat / SLA
              </th>
              <th scope="col" className="w-56">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {items.map((item, i) => (
              <Row
                key={`${item.editionDate}|${item.source}|${item.sourceRef}`}
                item={item}
                n={i + 1}
                now={now}
                canStatus={canStatus}
                canAssign={canAssign}
              />
            ))}
          </tbody>
        </table>
      )}

      <div className="space-y-2 border-t border-line px-4 py-3 text-sm text-fg-muted md:px-5">
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
          <li className="flex items-center gap-1.5">
            <Raci letter="R" title="Responsible" /> Responsible = PIC unit
            pelaksana deliverable
          </li>
          <li className="flex items-center gap-1.5">
            <Raci letter="A" title="Accountable" /> Accountable = {DEPUTI.title}{" "}
            · {DEPUTI.role}
          </li>
          <li className="flex items-center gap-1.5">
            <Raci letter="C" title="Consulted" /> Consulted = unit pendukung
          </li>
          <li className="flex items-center gap-1.5">
            <Raci letter="I" title="Informed" /> Informed = K/L / divisi taktis
            di kolom aksi
          </li>
        </ul>
        <p className="text-fg-subtle">
          SLA: ≤ 6 jam · 24–72 jam · ≤ 7 hari, dihitung dari pukul 08.00 WIB
          tanggal edisi.
        </p>
        <p className="text-xs text-fg-subtle">{provenance}</p>
        {pending}
      </div>
    </SectionPanel>
  );
}
