"use client";

import { useState } from "react";
import { Download, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";

/** Interactive overlays for the design gallery (dev only). */
export function OverlayDemos() {
  const [dialog, setDialog] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => setDrawer(true)}>
        Buka drawer
      </Button>
      <Button variant="secondary" onClick={() => setDialog(true)}>
        Buka dialog
      </Button>
      <Button variant="ghost" onClick={() => toast("Draf tersimpan", "success")}>
        Toast sukses
      </Button>
      <Button variant="ghost" onClick={() => toast("Gagal menyimpan. Coba lagi.", "error")}>
        Toast galat
      </Button>
      <Button
        icon={<Send aria-hidden />}
        loading={busy}
        onClick={() => {
          setBusy(true);
          setTimeout(() => setBusy(false), 1500);
        }}
      >
        Ajukan
      </Button>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        eyebrow="Isu · Detail"
        title="Contoh judul isu untuk drawer detail"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(false)}>
              Tutup
            </Button>
            <Button icon={<Download aria-hidden />}>Unduh</Button>
          </>
        }
      >
        <p className="text-base text-fg-muted">
          Ringkasan satu kalimat, lalu maksimal empat angka, tren, analisis, dan bukti dengan sumber.
        </p>
      </Drawer>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Nonaktifkan pengguna?"
        description="Sesi aktifnya langsung berakhir. Tindakan ini tercatat di log audit."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>
              Batal
            </Button>
            <Button variant="danger" icon={<Trash2 aria-hidden />} onClick={() => setDialog(false)}>
              Nonaktifkan
            </Button>
          </>
        }
      />
    </div>
  );
}
