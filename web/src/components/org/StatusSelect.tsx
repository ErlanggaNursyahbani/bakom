"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Chip, useToast, type ChipTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  STATUSES,
  STATUS_LABEL,
  type OrgSource,
  type OrgStatus,
} from "@/lib/org/rules";
import { useOrgActions } from "./OrgActions";

const STATUS_TONE: Record<OrgStatus, ChipTone> = {
  baru: "neutral",
  dikerjakan: "gold",
  selesai: "positive",
};
const SELECT_TONE: Record<OrgStatus, string> = {
  baru: "bg-neutral-soft text-neutral-fg border-line-strong",
  dikerjakan: "bg-gold-soft text-gold-fg border-gold/45",
  selesai: "bg-positive-soft text-positive-fg border-positive/45",
};

/** Baru / Dikerjakan / Selesai, saved right away (ubah_status_aksi); a read-only chip without the capability. */
export function StatusSelect({
  editionDate,
  source,
  sourceRef,
  status,
  canEdit,
  label,
}: {
  editionDate: string;
  source: OrgSource;
  sourceRef: string;
  status: OrgStatus;
  canEdit: boolean;
  label: string;
}) {
  const [value, setValue] = useState(status);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  const actions = useOrgActions();
  if (!canEdit)
    return (
      <Chip tone={STATUS_TONE[status]} dot>
        {STATUS_LABEL[status]}
      </Chip>
    );

  function change(next: OrgStatus) {
    const prev = value;
    setValue(next);
    startTransition(async () => {
      const res = await actions.setStatus({
        editionDate,
        source,
        sourceRef,
        status: next,
      });
      if (!res.ok) {
        setValue(prev);
        toast(res.error, "error");
        return;
      }
      toast(`Status diperbarui: ${STATUS_LABEL[next]}`, "success");
      if (actions.refresh) actions.refresh();
      else router.refresh();
    });
  }

  return (
    <select
      aria-label={label}
      value={value}
      disabled={pending}
      aria-busy={pending || undefined}
      onChange={(e) => change(e.target.value as OrgStatus)}
      className={cn(
        "h-10 rounded-full border px-3 font-display text-sm font-extrabold hover:border-accent-line focus-visible:border-accent disabled:opacity-60 [&_option]:bg-surface [&_option]:text-fg",
        SELECT_TONE[value],
      )}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}
