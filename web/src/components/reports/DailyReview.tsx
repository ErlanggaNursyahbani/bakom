"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Undo2, X } from "lucide-react";
import { Button, Dialog, useToast } from "@/components/ui";
import { publishDailyAction, rejectDailyAction, withdrawDailyAction, type DailyActionResult } from "@/lib/reports/daily-actions";

type Action = "publish" | "reject" | "withdraw";

const ACTIONS: Record<
  Action,
  {
    button: string;
    icon: ReactNode;
    variant: "primary" | "ghost";
    title: (name: string) => string;
    description: string;
    confirm: string;
    danger: boolean;
    run: (id: number) => Promise<DailyActionResult>;
    done: (name: string) => string;
  }
> = {
  publish: {
    button: "Terbitkan",
    icon: <BadgeCheck aria-hidden />,
    variant: "primary",
    title: (n) => `Terbitkan ${n}?`,
    description: "Semua peran, termasuk Viewer, bisa mengunduhnya.",
    confirm: "Terbitkan",
    danger: false,
    run: publishDailyAction,
    done: (n) => `${n} terbit.`,
  },
  reject: {
    button: "Tolak",
    icon: <X aria-hidden />,
    variant: "ghost",
    title: (n) => `Tolak draf ${n}?`,
    description: "Draf tidak tampil untuk Viewer dan tidak dikirim. Pipeline bisa membuat ulang draf untuk tanggal ini.",
    confirm: "Tolak draf",
    danger: true,
    run: rejectDailyAction,
    done: (n) => `Draf ${n} ditolak.`,
  },
  withdraw: {
    button: "Tarik",
    icon: <Undo2 aria-hidden />,
    variant: "ghost",
    title: (n) => `Tarik ${n}?`,
    description:
      "Laporan kembali menjadi draf: Viewer tidak lagi bisa mengunduhnya. Admin bisa menerbitkannya lagi, atau pipeline membuatnya ulang untuk tanggal ini.",
    confirm: "Tarik laporan",
    danger: true,
    run: withdrawDailyAction,
    done: (n) => `${n} ditarik menjadi draf.`,
  },
};

/** Terbitkan / Tolak (a draft) or Tarik (a published report), each behind a confirmation. */
export function DailyReview({ id, name, actions }: { id: number; name: string; actions: Action[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = () => {
    setOpen(null);
    setError(null);
  };
  const a = open ? ACTIONS[open] : null;
  const run = () =>
    a &&
    start(async () => {
      const res = await a.run(id);
      if (!res.ok) return setError(res.error);
      close();
      toast(a.done(name), "success");
      router.refresh();
    });

  return (
    <>
      {actions.map((k) => (
        <Button key={k} size="sm" variant={ACTIONS[k].variant} icon={ACTIONS[k].icon} onClick={() => setOpen(k)}>
          {ACTIONS[k].button}
        </Button>
      ))}
      <Dialog
        open={a !== null}
        onClose={close}
        title={a?.title(name) ?? ""}
        description={a?.description}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Batal
            </Button>
            <Button variant={a?.danger ? "danger" : "primary"} loading={pending} onClick={run}>
              {a?.confirm}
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
    </>
  );
}
