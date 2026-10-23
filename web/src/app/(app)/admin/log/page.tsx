import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { ButtonLink, Chip, Drawer, EmptyState, PageHeader, Table, buttonClass, type Column } from "@/components/ui";
import { inputCls } from "@/components/admin/Form";
import { VerifyChainButton } from "@/components/admin/VerifyChainButton";
import { auditView } from "@/lib/audit";
import { can, requireCapability } from "@/lib/auth";
import {
  AUDIT_EXPORT_MAX,
  SYSTEM_ACTOR,
  actionGroups,
  actionLabel,
  actionTone,
  filterQuery,
  hasActiveFilter,
  pageInfo,
  parseAuditFilter,
} from "@/lib/admin/audit-filter";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import {
  auditActions,
  auditCount,
  auditEntry,
  auditPage,
  lastChainCheck,
  listUserOptions,
  type AuditRow,
  type ChainCheck,
} from "@/lib/queries/admin";

export const metadata: Metadata = { title: "Log Audit" };

const labelCls = "block text-sm font-semibold text-fg";

function Actor({ row }: { row: Pick<AuditRow, "actorEmail" | "actorName"> }) {
  if (!row.actorEmail) return <span className="text-fg-subtle">Sistem</span>;
  return (
    <span className="block min-w-0">
      <span className="block truncate text-fg">{row.actorName || row.actorEmail}</span>
      {row.actorName && <span className="block truncate text-xs text-fg-subtle">{row.actorEmail}</span>}
    </span>
  );
}

function Target({ row }: { row: Pick<AuditRow, "targetType" | "targetId"> }) {
  if (!row.targetType && !row.targetId) return <span className="text-fg-subtle">—</span>;
  return (
    <span className="block max-w-64 truncate text-fg-muted" title={`${row.targetType ?? ""} ${row.targetId ?? ""}`}>
      {row.targetType}
      {row.targetId && <span className="num text-fg"> {row.targetId}</span>}
    </span>
  );
}

/** Chain status above the log (DESIGN §10), from the last "Verifikasi rantai" run. */
function ChainChip({ check }: { check: ChainCheck | null }) {
  if (!check) return <Chip tone="neutral">Rantai belum diverifikasi</Chip>;
  const when = `Diverifikasi ${fmtDateTime(check.at)}`;
  return check.ok ? (
    <Chip tone="positive" dot title={when}>
      Rantai utuh · <span className="num">{fmtNumber(check.checked)}</span> entri
    </Chip>
  ) : (
    <Chip tone="negative-solid" title={when}>
      Rantai rusak di #<span className="num">{check.brokenAt}</span>
    </Chip>
  );
}

export default async function AdminLogPage({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireCapability("lihat_log_audit");
  const sp = await searchParams;
  const filter = parseAuditFilter(sp);
  const itemId = Number.parseInt(first(sp.item) ?? "", 10);

  const [total, actions, users, chain] = await Promise.all([auditCount(filter), auditActions(), listUserOptions(), lastChainCheck()]);
  const info = pageInfo(total, filter.page);
  const [rows, selected] = await Promise.all([
    auditPage(filter, info.offset),
    Number.isSafeInteger(itemId) && itemId > 0 ? auditEntry(itemId) : Promise.resolve(null),
  ]);
  const filters = { ...filter, page: undefined };
  await auditView(admin.id, "/admin/log", { filters, page: info.page, ...(selected ? { item: selected.id } : {}) });

  const base = filterQuery(filter, { page: info.page });
  const itemHref = (id: number) => `/admin/log${base}${base ? "&" : "?"}item=${id}`;
  const active = hasActiveFilter(filter);

  const columns: Column<AuditRow>[] = [
    {
      key: "ts",
      header: "Waktu (WIB)",
      render: (r) => (
        <>
          <span className="num whitespace-nowrap">{fmtDateTime(r.ts).replace(" WIB", "")}</span>
          {/* Phones: the actor column is hidden, so name the actor here. */}
          <span className="mt-0.5 block max-w-40 truncate text-xs text-fg-subtle sm:hidden">
            {r.actorEmail ? r.actorName || r.actorEmail : "Sistem"}
          </span>
        </>
      ),
    },
    {
      key: "action",
      header: "Aksi",
      render: (r) => (
        <Chip tone={actionTone(r.action)} title={r.action}>
          {actionLabel(r.action)}
        </Chip>
      ),
    },
    { key: "actor", header: "Aktor", className: "hidden sm:table-cell", render: (r) => <Actor row={r} /> },
    { key: "target", header: "Target", className: "hidden lg:table-cell", render: (r) => <Target row={r} /> },
    {
      key: "hash",
      header: "Hash",
      className: "hidden xl:table-cell",
      render: (r) => (
        <span className="num text-fg-muted" title={r.hash}>
          {r.hash.slice(0, 10)}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Siapa melakukan apa, kapan?"
        chips={<ChainChip check={chain} />}
        title={
          active
            ? `${fmtNumber(total)} entri cocok dengan filter.`
            : `${fmtNumber(total)} entri tercatat; log hanya bisa ditambah, tidak bisa diubah.`
        }
        description="Setiap entri terkunci dengan hash entri sebelumnya. Verifikasi rantai menghitung ulang semuanya."
        actions={
          <>
            <VerifyChainButton />
            {can(admin, "ekspor_csv") && (
            <ButtonLink
              href={`/admin/log/export${filterQuery(filter, { page: 1 })}`}
              prefetch={false}
              variant="secondary"
              icon={<Download aria-hidden className="size-4" />}
              title={`CSV, maksimal ${fmtNumber(AUDIT_EXPORT_MAX)} baris terbaru sesuai filter`}
            >
              Unduh CSV
            </ButtonLink>
            )}
          </>
        }
      />

      <form method="get" className="mb-5 grid gap-3 rounded-[var(--radius-md)] bg-sunken p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_0.8fr_0.8fr_1fr_auto]">
        <div className="space-y-1.5">
          <label htmlFor="actor" className={labelCls}>
            Aktor
          </label>
          <select id="actor" name="actor" defaultValue={filter.actor ?? ""} className={inputCls}>
            <option value="">Semua aktor</option>
            <option value={SYSTEM_ACTOR}>Sistem (tanpa pengguna)</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name ? `${u.name} · ${u.email}` : u.email}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="action" className={labelCls}>
            Aksi
          </label>
          <select id="action" name="action" defaultValue={filter.action ?? ""} className={inputCls}>
            <option value="">Semua aksi</option>
            <optgroup label="Kelompok">
              {actionGroups(actions).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </optgroup>
            <optgroup label="Aksi">
              {actions.map((a) => (
                <option key={a} value={a}>
                  {actionLabel(a)} ({a})
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="from" className={labelCls}>
            Dari
          </label>
          <input id="from" name="from" type="date" defaultValue={filter.from ?? ""} className={inputCls} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="to" className={labelCls}>
            Sampai
          </label>
          <input id="to" name="to" type="date" defaultValue={filter.to ?? ""} className={inputCls} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="target" className={labelCls}>
            Target
          </label>
          <input
            id="target"
            name="target"
            type="search"
            defaultValue={filter.target ?? ""}
            placeholder="mis. brief, user, id"
            className={inputCls}
          />
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" className={buttonClass("primary")}>
            Terapkan
          </button>
          {active && (
            <Link href="/admin/log" className={buttonClass("ghost")}>
              Reset
            </Link>
          )}
        </div>
      </form>

      <Table
        caption="Entri log audit, terbaru di atas"
        columns={columns}
        rows={rows}
        rowKey={(r) => String(r.id)}
        rowHref={(r) => itemHref(r.id)}
        dense
        empty={<EmptyState title="Tidak ada entri" description={active ? "Ubah atau reset filter." : undefined} />}
      />

      {total > 0 && (
        <nav aria-label="Halaman log" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-fg-muted">
          <p className="num">
            {fmtNumber(info.firstRow)}–{fmtNumber(info.lastRow)} dari {fmtNumber(total)} · halaman {fmtNumber(info.page)}/
            {fmtNumber(info.pages)}
          </p>
          <div className="flex gap-2">
            <PageLink href={`/admin/log${filterQuery(filter, { page: info.page - 1 })}`} disabled={!info.hasPrev}>
              <ChevronLeft aria-hidden className="size-4" /> Sebelumnya
            </PageLink>
            <PageLink href={`/admin/log${filterQuery(filter, { page: info.page + 1 })}`} disabled={!info.hasNext}>
              Berikutnya <ChevronRight aria-hidden className="size-4" />
            </PageLink>
          </div>
        </nav>
      )}

      {selected && (
        <Drawer
          closeHref={`/admin/log${base}`}
          eyebrow={`Entri #${selected.id}`}
          title={actionLabel(selected.action)}
          headerExtra={<Chip tone={actionTone(selected.action)}>{selected.action}</Chip>}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
            <dt className="text-fg-subtle">Waktu</dt>
            <dd className="num text-fg">
              {fmtDateTime(selected.ts)}
              <span className="block text-xs text-fg-subtle">{selected.ts.toISOString()} (UTC)</span>
            </dd>
            <dt className="text-fg-subtle">Aktor</dt>
            <dd>
              <Actor row={selected} />
            </dd>
            <dt className="text-fg-subtle">Target</dt>
            <dd>
              <Target row={selected} />
            </dd>
            <dt className="text-fg-subtle">IP</dt>
            <dd className="num text-fg">{selected.ip ?? "—"}</dd>
          </dl>

          <h3 className="mt-6 mb-2 text-base font-bold text-fg">Rincian</h3>
          {Object.keys(selected.meta ?? {}).length ? (
            <pre className="num overflow-x-auto rounded-[var(--radius-md)] bg-sunken p-3 text-xs leading-5 whitespace-pre-wrap text-fg">
              {JSON.stringify(selected.meta, null, 2)}
            </pre>
          ) : (
            <p className="text-sm text-fg-subtle">Tidak ada rincian tambahan.</p>
          )}

          <h3 className="mt-6 mb-2 text-base font-bold text-fg">Rantai hash</h3>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-fg-subtle">Hash sebelumnya</dt>
              <dd className="num break-all text-fg-muted">{selected.prevHash}</dd>
            </div>
            <div>
              <dt className="text-fg-subtle">Hash entri ini</dt>
              <dd className="num break-all text-fg">{selected.hash}</dd>
            </div>
          </dl>
        </Drawer>
      )}
    </>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: ReactNode }) {
  if (disabled) {
    return (
      <span aria-disabled className={buttonClass("secondary", "sm")}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className={buttonClass("secondary", "sm")}>
      {children}
    </Link>
  );
}
