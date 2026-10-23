"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Send, Undo2 } from "lucide-react";
import { Button, Dialog, useToast } from "@/components/ui";
import { approveBriefAction, requestChangesAction, submitBriefAction, type ActionResult } from "@/lib/reports/actions";
import type { BriefStatus, Check } from "@/lib/reports/workflow";
import { useEditorDirty, useEditorFlush } from "./EditorContext";

interface Props {
  briefId: string;
  status: BriefStatus;
  approve: Check;
  /** Tier checks (workflow.can): without them the buttons are disabled or hidden, with the reason shown. */
  submit: Check;
  review: Check;
}

type Open = null | "submit" | "approve" | "changes";

/** Approva-style action block: Ajukan → Setujui & terbitkan / Minta perubahan. */
export function WorkflowActions({ briefId, status, approve, submit: submitCheck, review }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const flush = useEditorFlush();
  const [dirty] = useEditorDirty();
  const [open, setOpen] = useState<Open>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const commentId = useId();

  const close = () => {
    setOpen(null);
    setComment("");
    setError(null);
  };

  const run = (fn: () => Promise<ActionResult>, success: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      close();
      toast(success, "success");
      router.refresh();
    });

  const submit = () =>
    run(async () => {
      if (flush?.current && !(await flush.current())) return { ok: false, error: "Perubahan terakhir gagal disimpan. Simpan dulu lalu ajukan lagi." };
      return submitBriefAction(briefId);
    }, "Brief diajukan untuk persetujuan.");

  if (status === "published") return null;

  const commentField = (required: boolean) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={commentId} className="text-sm font-semibold text-fg-muted">
        {required ? "Apa yang perlu diubah?" : "Komentar (opsional)"}
      </label>
      <textarea
        id={commentId}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={1000}
        rows={4}
        required={required}
        className="rounded-[var(--radius-sm)] border border-line-strong bg-surface p-3 text-base text-fg placeholder:text-fg-subtle"
        placeholder={required ? "Mis. lengkapi arahan untuk isu karhutla." : "Catatan untuk riwayat persetujuan"}
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-negative-fg">
          {error}
        </p>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      {status === "draft" && (
        // Unsaved edits make "Simpan versi" the primary action; submitting saves them first anyway.
        <Button
          size="sm"
          variant={dirty ? "secondary" : "primary"}
          icon={<Send aria-hidden className="size-4" />}
          onClick={() => setOpen("submit")}
          disabled={!submitCheck.ok}
        >
          Ajukan persetujuan
        </Button>
      )}
      {status === "draft" && !submitCheck.ok && <p className="text-xs text-fg-muted">{submitCheck.reason}</p>}
      {status === "in_review" && !review.ok && <p className="text-sm text-fg-muted">{review.reason}</p>}
      {status === "in_review" && review.ok && (
        <>
          <Button icon={<BadgeCheck aria-hidden className="size-4" />} onClick={() => setOpen("approve")} disabled={!approve.ok}>
            Setujui &amp; terbitkan
          </Button>
          {!approve.ok && <p className="text-xs text-fg-muted">{approve.reason}</p>}
          <Button variant="secondary" icon={<Undo2 aria-hidden className="size-4" />} onClick={() => setOpen("changes")}>
            Minta perubahan
          </Button>
        </>
      )}

      <Dialog
        open={open === "submit"}
        onClose={close}
        title="Ajukan brief untuk persetujuan?"
        description="Isi dikunci selama peninjauan. Peninjau bisa menerbitkan atau mengembalikannya ke draf."
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Batal
            </Button>
            <Button onClick={submit} loading={pending}>
              Ajukan
            </Button>
          </>
        }
      >
        {error && (
          <p role="alert" className="text-sm font-semibold text-negative-fg">
            {error}
          </p>
        )}
      </Dialog>

      <Dialog
        open={open === "approve"}
        onClose={close}
        title="Setujui dan terbitkan?"
        description="Versi ini menjadi versi terbit: terkunci, tidak bisa diubah, dan siap diunduh sebagai PDF."
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Batal
            </Button>
            <Button onClick={() => run(() => approveBriefAction(briefId, comment), "Brief disetujui dan terbit.")} loading={pending}>
              Setujui &amp; terbitkan
            </Button>
          </>
        }
      >
        {commentField(false)}
      </Dialog>

      <Dialog
        open={open === "changes"}
        onClose={close}
        title="Kembalikan ke draf"
        description="Brief kembali bisa diedit. Alasan Anda tercatat di riwayat persetujuan."
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Batal
            </Button>
            <Button
              variant="danger"
              onClick={() => run(() => requestChangesAction(briefId, comment), "Brief dikembalikan ke draf.")}
              loading={pending}
              disabled={comment.trim().length < 3}
            >
              Minta perubahan
            </Button>
          </>
        }
      >
        {commentField(true)}
      </Dialog>
    </div>
  );
}
