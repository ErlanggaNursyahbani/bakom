"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, UserPlus } from "lucide-react";
import { Button, Chip, Drawer, useToast } from "@/components/ui";
import {
  dueAt,
  SLA_LABEL,
  suggestUnits,
  type OrgSource,
  type Priority,
} from "@/lib/org/rules";
import { DEPUTI, UNITS, unitOf, type UnitKey } from "@/lib/org/units";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { fieldCls } from "./field";
import { useOrgActions } from "./OrgActions";

export interface AssignProps {
  /** Edition the item comes from (e.g. the Overview's `arahanDate`), YYYY-MM-DD. */
  editionDate: string;
  source: OrgSource;
  /** Stable id of the item within (edition, source): the recommendation id for Arahan, any stable key for Isu kritis. */
  sourceRef: string;
  what: string;
  /** Pelaksana / K/L terkait (Informed). */
  informed?: string | null;
  /** The "kapan" text; it can shorten the deadline ("10.00", "24 jam", "sore"). */
  whenText?: string | null;
  /** Internal urgency: drives the deadline, never shown as a label. */
  priority: Priority;
  isu?: string | null;
}

/** "Unit 2 · Narrative & Messaging Architect" */
const unitOption = (k: UnitKey) => `Unit ${unitOf(k).no} · ${unitOf(k).name}`;

/**
 * "Tugaskan" button + drawer (PIC with the automatic suggestion, Pendukung, Accountable line). After saving it
 * reads "✓ <unit>". Without the tugaskan_aksi capability it only shows the assigned unit, if any.
 * Server pages use `AssignButton` (it loads `assignedUnit` and `canAssign` itself).
 */
export function AssignDrawerButton({
  assignedUnit,
  canAssign,
  ...item
}: AssignProps & { assignedUnit: UnitKey | null; canAssign: boolean }) {
  const suggestion = suggestUnits(
    item.what,
    item.source,
    item.priority,
    item.informed ?? null,
  );
  const [open, setOpen] = useState(false);
  const [assigned, setAssigned] = useState(assignedUnit);
  const [pic, setPic] = useState<UnitKey>(assignedUnit ?? suggestion.pic);
  const [support, setSupport] = useState<UnitKey | "">(
    suggestion.support.find((s) => s !== pic) ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  const actions = useOrgActions();
  const ids = { pic: useId(), support: useId() };

  const label = assigned ? unitOf(assigned).short : null;
  if (!canAssign)
    return label ? (
      <Chip tone="accent" icon={<Check aria-hidden />}>
        {label}
      </Chip>
    ) : null;

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await actions.assign({
        ...item,
        pic,
        support: support || null,
      });
      if (!res.ok) return setError(res.error);
      setAssigned(pic);
      setOpen(false);
      toast(
        `Ditugaskan ke ${unitOf(pic).name} · lihat di Organisasi Deputi I`,
        "success",
      );
      if (actions.refresh) actions.refresh();
      else router.refresh();
    });
  }

  const due = dueAt(item.editionDate, item.priority, item.whenText ?? null);
  return (
    <>
      <Button
        variant={assigned ? "secondary" : "ghost"}
        size="sm"
        icon={assigned ? <Check aria-hidden /> : <UserPlus aria-hidden />}
        onClick={() => setOpen(true)}
        aria-label={
          assigned
            ? `Ditugaskan ke ${unitOf(assigned).name}; ubah penugasan`
            : "Tugaskan aksi ini ke unit Deputi I"
        }
      >
        {label ?? "Tugaskan"}
      </Button>
      {open && (
        <Drawer
          onClose={() => setOpen(false)}
          eyebrow={item.isu ?? "Organisasi Deputi I"}
          title="Tugaskan aksi"
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Batal
              </Button>
              <Button
                onClick={save}
                loading={pending}
                icon={<UserPlus aria-hidden />}
              >
                Tugaskan
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <div>
              <p className="rounded-[var(--radius-md)] bg-sunken px-4 py-3 text-base text-pretty text-fg">
                {item.what}
              </p>
              <p className="mt-2 text-sm text-fg-muted">
                <span className="text-fg-subtle">
                  Pelaksana / K/L terkait (Informed):{" "}
                </span>
                {item.informed || "—"}
                <span className="text-fg-subtle"> · Waktu: </span>
                {item.whenText || "—"}
              </p>
            </div>
            <div>
              <label
                htmlFor={ids.pic}
                className="mb-1 block text-sm font-semibold text-fg-muted"
              >
                PIC unit (Responsible)
              </label>
              <select
                id={ids.pic}
                value={pic}
                onChange={(e) => {
                  const next = e.target.value as UnitKey;
                  setPic(next);
                  if (support === next) setSupport("");
                }}
                className={fieldCls}
              >
                {UNITS.map((u) => (
                  <option key={u.key} value={u.key}>
                    {unitOption(u.key)}
                    {u.key === suggestion.pic ? " (usulan)" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-fg-subtle">
                Usulan otomatis dari kata kunci scope unit; boleh diubah.
              </p>
            </div>
            <div>
              <label
                htmlFor={ids.support}
                className="mb-1 block text-sm font-semibold text-fg-muted"
              >
                Pendukung (Consulted)
              </label>
              <select
                id={ids.support}
                value={support}
                onChange={(e) => setSupport(e.target.value as UnitKey | "")}
                className={fieldCls}
              >
                <option value="">Tanpa pendukung</option>
                {UNITS.filter((u) => u.key !== pic).map((u) => (
                  <option key={u.key} value={u.key}>
                    {unitOption(u.key)}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-sm text-fg-muted">
              <span className="text-fg-subtle">Accountable: </span>
              {DEPUTI.title} · {DEPUTI.bidang} · {DEPUTI.role}.
              <br />
              <span className="text-fg-subtle">Tenggat: </span>
              <span className="num text-fg">{fmtDateTime(due)}</span> (
              {SLA_LABEL[item.priority]}, dihitung dari edisi{" "}
              <span className="num">{fmtDate(item.editionDate)}</span>).
            </p>
            {error && (
              <p
                role="alert"
                className="rounded-[var(--radius-md)] bg-negative-soft px-3 py-2 text-sm text-negative-fg"
              >
                {error}
              </p>
            )}
          </div>
        </Drawer>
      )}
    </>
  );
}
