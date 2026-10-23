import { Check, ShieldCheck } from "lucide-react";
import { Card, Chip, Table, type Column } from "@/components/ui";
import { CAPABILITIES, CAPABILITY_DEFS, ROLES, ROLE_LABEL, type Capability, type Role } from "@/lib/auth/capabilities";
import { TIER_INFO } from "@/lib/admin/rules";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";

export function RoleChip({ role }: { role: Role }) {
  return <Chip tone={TIER_INFO[role].tone}>{ROLE_LABEL[role]}</Chip>;
}

/** The five tiers with the real number of active accounts in each; the viewer's own tier is highlighted. */
export function TierCards({ counts, mine }: { counts: Record<Role, number>; mine: Role }) {
  return (
    // Phones: one swipeable row, so the user table stays near the top. From 640px: a grid.
    <ul
      aria-label="Tier akun"
      tabIndex={0}
      className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-5"
    >
      {ROLES.map((role) => {
        const t = TIER_INFO[role];
        const own = role === mine;
        return (
          <li
            key={role}
            className={cn(
              "flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col gap-3 rounded-[var(--radius-lg)] border p-4 sm:w-auto",
              own ? "border-accent-line bg-surface-2 bg-[linear-gradient(160deg,var(--accent-soft),transparent_60%)] shadow-[var(--glow)]" : "border-line bg-panel shadow-1",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-md font-black text-fg">{ROLE_LABEL[role]}</h3>
                <p className="text-xs text-fg-subtle">{t.limit}</p>
              </div>
              <Chip tone={t.tone}>{t.code}</Chip>
            </div>
            <p className="flex items-baseline gap-1.5">
              <span className="num text-2xl font-bold text-fg">{fmtNumber(counts[role])}</span>
              <span className="text-sm text-fg-subtle">akun aktif</span>
            </p>
            <p className="text-sm text-fg-muted">{t.summary}</p>
            {own && <p className="mt-auto text-xs font-bold text-accent-fg">Tier Anda</p>}
          </li>
        );
      })}
    </ul>
  );
}

function GrantCell({ grant, label }: { grant: boolean | string; label: string }) {
  if (grant === true) {
    return (
      <span className="inline-flex text-positive-fg" title={`${label}: penuh`}>
        <Check aria-hidden className="size-4" strokeWidth={2.5} />
        <span className="sr-only">Ya</span>
      </span>
    );
  }
  if (grant === false) {
    return (
      <span className="text-fg-subtle" title={`${label}: tidak`}>
        <span aria-hidden>—</span>
        <span className="sr-only">Tidak</span>
      </span>
    );
  }
  return (
    <Chip tone="gold" title={`${label}: ${grant}`}>
      Terbatas
    </Chip>
  );
}

/** "Admin · Kelola pengguna: Hanya Analyst, Operator, Viewer" for every limited grant, read from the map. */
function limits(): string[] {
  return CAPABILITIES.flatMap((c) =>
    ROLES.flatMap((r) => {
      const g = CAPABILITY_DEFS[c].grants[r];
      return typeof g === "string" ? [`${ROLE_LABEL[r]} · ${CAPABILITY_DEFS[c].label}: ${g}`] : [];
    }),
  );
}

/** Capabilities × tiers, rendered straight from the code map (lib/auth/capabilities.ts). */
export function PermissionMatrix() {
  const columns: Column<Capability>[] = [
    { key: "cap", header: "Kapabilitas", render: (c) => <span className="font-semibold text-fg">{CAPABILITY_DEFS[c].label}</span>, className: "min-w-52" },
    ...ROLES.map(
      (role): Column<Capability> => ({
        key: role,
        header: <abbr title={ROLE_LABEL[role]} className="no-underline">{TIER_INFO[role].code}</abbr>,
        align: "center",
        className: "w-20",
        render: (c) => <GrantCell grant={CAPABILITY_DEFS[c].grants[role]} label={ROLE_LABEL[role]} />,
      }),
    ),
  ];
  return (
    <Card
      title="Matriks izin per tier"
      description="Sumber yang sama dengan pemeriksaan server: setiap aksi dan halaman memeriksa kapabilitas ini."
      padded={false}
    >
      <Table caption="Matriks izin: kapabilitas per tier akun" columns={columns} rows={[...CAPABILITIES]} rowKey={(c) => c} dense className="rounded-none border-0 shadow-none" />
      <div className="space-y-1 px-4 py-3 text-xs text-fg-subtle md:px-5">
        <p>Centang = penuh · Terbatas = boleh dengan batas · — = tidak.</p>
        {limits().map((l) => (
          <p key={l}>
            <span className="font-semibold text-gold-fg">Terbatas</span> · {l}
          </p>
        ))}
      </div>
    </Card>
  );
}

/** "Aturan tier akun": each rule is enforced in code; the texts come from tierRules() with live settings. */
export function TierRules({ rules }: { rules: string[] }) {
  return (
    <Card title="Aturan tier akun" description="Ditegakkan oleh server, bukan sekadar anjuran.">
      <ul className="flex flex-col gap-3">
        {rules.map((r) => (
          <li key={r} className="flex gap-2.5 text-sm text-fg">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-fg" />
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
