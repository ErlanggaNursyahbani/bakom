import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { Chip, Drawer, EmptyState, PageHeader, Table, Tabs, type Column } from "@/components/ui";
import { CreateUserDialog } from "@/components/admin/CreateUserDialog";
import { inputCls } from "@/components/admin/Form";
import { PermissionMatrix, RoleChip, TierCards, TierRules } from "@/components/admin/TierPanels";
import { UserActions } from "@/components/admin/UserActions";
import { auditView } from "@/lib/audit";
import { requireCapability } from "@/lib/auth";
import { ROLES, manageableRoles, type Role } from "@/lib/auth/capabilities";
import { actionLabel } from "@/lib/admin/audit-filter";
import { tierRules, usersHeadline } from "@/lib/admin/rules";
import { getSetting } from "@/lib/settings";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getSessionSetting, listUsers, userActivity } from "@/lib/queries/admin";
import type { AdminUserRow } from "@/lib/queries/admin";

export const metadata: Metadata = { title: "Pengguna" };

type Status = "aktif" | "nonaktif" | "semua";

function hrefWith(sp: Record<string, string | string[] | undefined>, changes: Record<string, string | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.set(k, v);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) p.delete(k);
    else p.set(k, v);
  }
  const qs = p.toString();
  return `/admin/pengguna${qs ? `?${qs}` : ""}`;
}

function MfaChip({ on }: { on: boolean }) {
  return on ? (
    <Chip tone="positive" dot>
      MFA aktif
    </Chip>
  ) : (
    <Chip tone="gold" dot>
      Belum MFA
    </Chip>
  );
}

export default async function AdminPenggunaPage({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireCapability("kelola_pengguna");
  const sp = await searchParams;
  const statusParam = first(sp.status);
  const status: Status = statusParam === "nonaktif" || statusParam === "semua" ? statusParam : "aktif";
  const q = (first(sp.q) ?? "").trim().toLowerCase().slice(0, 100);
  const itemId = first(sp.item);

  const [users, session, fourEyes] = await Promise.all([listUsers(), getSessionSetting(), getSetting("four_eyes")]);
  const active = users.filter((u) => u.active);
  const counts = Object.fromEntries(ROLES.map((r) => [r, active.filter((u) => u.role === r).length])) as Record<Role, number>;
  const rows = users
    .filter((u) => (status === "semua" ? true : status === "aktif" ? u.active : !u.active))
    .filter((u) => !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q));
  const selected = itemId ? users.find((u) => u.id === itemId) : undefined;
  const activity = selected ? await userActivity(selected.id) : [];
  await auditView(admin.id, "/admin/pengguna", selected ? { item: selected.id } : {});

  const columns: Column<AdminUserRow>[] = [
    {
      key: "name",
      header: "Pengguna",
      sortValue: (u) => u.name || u.email,
      render: (u) => (
        <span className="block min-w-0">
          <span className="block font-semibold text-fg">{u.name || "—"}</span>
          <span className="block truncate text-sm text-fg-muted">{u.email}</span>
        </span>
      ),
    },
    { key: "role", header: "Peran", sortValue: (u) => ROLES.indexOf(u.role), render: (u) => <RoleChip role={u.role} /> },
    {
      key: "mfa",
      header: "MFA",
      sortValue: (u) => (u.mfaEnabled ? 1 : 0),
      render: (u) =>
        u.active ? (
          <MfaChip on={u.mfaEnabled} />
        ) : (
          <Chip tone="negative" dot>
            Nonaktif
          </Chip>
        ),
    },
    {
      key: "sessions",
      header: "Sesi aktif",
      align: "right",
      className: "hidden md:table-cell",
      sortValue: (u) => u.activeSessions,
      render: (u) => <span className="num">{fmtNumber(u.activeSessions)}</span>,
    },
    {
      key: "last",
      header: "Login terakhir",
      align: "right",
      className: "hidden sm:table-cell",
      sortValue: (u) => u.lastLoginAt?.getTime() ?? null,
      render: (u) =>
        u.lastLoginAt ? (
          <span className="whitespace-nowrap" title={fmtDateTime(u.lastLoginAt)}>
            {fmtRelative(u.lastLoginAt)}
          </span>
        ) : (
          <span className="text-fg-subtle">Belum pernah</span>
        ),
    },
  ];

  const withoutMfa = active.filter((u) => !u.mfaEnabled).length;
  const inactive = users.length - active.length;
  const closeHref = hrefWith(sp, { item: null });

  return (
    <>
      <PageHeader
        eyebrow="Siapa punya akses?"
        title={usersHeadline({ active: active.length, withoutMfa, inactive })}
        description="Setiap perubahan peran, status, kata sandi dan MFA mengakhiri sesi pengguna itu dan tercatat di log audit."
        actions={<CreateUserDialog roles={manageableRoles(admin.role)} />}
      />

      <section aria-labelledby="tier-h" className="mb-8">
        <h2 id="tier-h" className="sr-only">
          Tier akun
        </h2>
        <TierCards counts={counts} mine={admin.role} />
      </section>

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs
          param="status"
          label="Status akun"
          defaultValue="aktif"
          tabs={[
            { value: "aktif", label: "Aktif" },
            { value: "nonaktif", label: "Nonaktif", count: inactive },
            { value: "semua", label: "Semua" },
          ]}
          className="md:border-b-0"
        />
        <form method="get" role="search" className="flex w-full gap-2 md:w-80">
          {status !== "aktif" && <input type="hidden" name="status" value={status} />}
          <label htmlFor="q" className="sr-only">
            Cari nama atau email
          </label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Cari nama atau email" className={inputCls} />
          <button
            type="submit"
            aria-label="Cari"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-line-strong bg-surface text-fg-muted hover:bg-sunken hover:text-fg"
          >
            <Search aria-hidden className="size-4" />
          </button>
        </form>
      </div>

      <Table
        caption="Daftar pengguna"
        columns={columns}
        rows={rows}
        rowKey={(u) => u.id}
        rowHref={(u) => hrefWith(sp, { item: u.id })}
        sort={first(sp.sort)}
        dense
        empty={
          <EmptyState
            title={q ? "Tidak ada yang cocok" : "Belum ada pengguna di sini"}
            description={q ? `Tidak ada nama atau email yang memuat “${q}”.` : undefined}
          />
        }
      />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PermissionMatrix />
        <TierRules rules={tierRules({ ...session.value, fourEyes: fourEyes.enabled })} />
      </div>

      {selected && (
        <Drawer
          closeHref={closeHref}
          eyebrow={selected.email}
          title={selected.name || selected.email}
          headerExtra={
            <>
              <RoleChip role={selected.role} />
              {selected.active ? <MfaChip on={selected.mfaEnabled} /> : <Chip tone="negative">Nonaktif</Chip>}
            </>
          }
        >
          <dl className="mb-6 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-fg-subtle">Dibuat</dt>
              <dd className="num text-fg">{fmtDateTime(selected.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-fg-subtle">Login terakhir</dt>
              <dd className="num text-fg">{fmtDateTime(selected.lastLoginAt, "Belum pernah")}</dd>
            </div>
            <div>
              <dt className="text-fg-subtle">Kata sandi diganti</dt>
              <dd className="num text-fg">{fmtDateTime(selected.passwordChangedAt)}</dd>
            </div>
            <div>
              <dt className="text-fg-subtle">Sesi aktif</dt>
              <dd className="num text-fg">{fmtNumber(selected.activeSessions)}</dd>
            </div>
          </dl>

          <UserActions
            user={{
              id: selected.id,
              name: selected.name,
              email: selected.email,
              role: selected.role,
              active: selected.active,
              mfaEnabled: selected.mfaEnabled,
            }}
            isSelf={selected.id === admin.id}
            roles={manageableRoles(admin.role)}
          />

          <section aria-labelledby="activity-h" className="mt-8">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 id="activity-h" className="text-base font-bold text-fg">
                Aktivitas terakhir
              </h3>
              <Link href={`/admin/log?actor=${selected.id}`} className="text-sm font-semibold text-fg-muted underline-offset-4 hover:text-fg hover:underline">
                Semua di log audit
              </Link>
            </div>
            {activity.length ? (
              <ol className="divide-y divide-line rounded-[var(--radius-md)] border border-line">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 text-fg">
                      {actionLabel(a.action)}
                      {a.actorEmail && a.actorEmail !== selected.email && (
                        <span className="text-fg-muted"> · oleh {a.actorEmail}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-fg-subtle" title={fmtDateTime(a.ts)}>
                      {fmtRelative(a.ts)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="Belum ada aktivitas" />
            )}
          </section>
        </Drawer>
      )}
    </>
  );
}
