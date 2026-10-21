"use client";

import { useActionState, useState } from "react";
import { saveFourEyesAction, saveSessionAction, saveViralAction } from "@/lib/admin/actions";
import { parseFormNumber } from "@/lib/admin/settings-form";
import { fmtNumber } from "@/lib/format";
import type { ViralConfig } from "@/lib/viral";
import { Field, FormError, SubmitButton, useResultToast } from "./Form";

const num = (n: number) => fmtNumber(n);

export function ViralForm({ value, version }: { value: ViralConfig; version: number }) {
  const [state, action] = useActionState(saveViralAction, {});
  useResultToast(state);
  const [gold, setGold] = useState(String(value.tierGoldMin).replace(".", ","));
  const [red, setRed] = useState(String(value.tierRedMin).replace(".", ","));
  const g = parseFormNumber(gold);
  const r = parseFormNumber(red);
  const previewOk = Number.isFinite(g) && Number.isFinite(r) && g < r && g >= 0 && r <= 100;
  const field = (name: keyof ViralConfig) => ({
    name,
    inputMode: "decimal" as const,
    required: true,
    defaultValue: String(value[name]).replace(".", ","),
  });

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="version" value={version} />
      <fieldset className="space-y-3">
        <legend className="text-base font-bold text-fg">Tier Viral Meter</legend>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field
            label="Sedang mulai di atas"
            {...field("tierGoldMin")}
            value={gold}
            defaultValue={undefined}
            onChange={(e) => setGold(e.target.value)}
          />
          <Field
            label="Tinggi mulai di atas"
            {...field("tierRedMin")}
            value={red}
            defaultValue={undefined}
            onChange={(e) => setRed(e.target.value)}
          />
        </div>
        {/* Live preview of the three bands on the 0–100 scale */}
        {previewOk && (
          <div aria-hidden className="space-y-1">
            <div className="flex h-3 overflow-hidden rounded-full">
              <span className="bg-neutral" style={{ width: `${g}%` }} />
              <span className="bg-gold" style={{ width: `${r - g}%` }} />
              <span className="bg-negative" style={{ width: `${100 - r}%` }} />
            </div>
            <p className="num text-xs text-fg-muted">
              Rendah 0–{num(g)} · Sedang {num(g)}–{num(r)} · Tinggi &gt;{num(r)}
            </p>
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-base font-bold text-fg">Aturan level Siaga</legend>
        <p className="text-sm text-fg-muted">Isu naik ke Siaga bila salah satu aturan terpenuhi; selain itu Waspada.</p>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field label="Aturan 1 · VM di atas" {...field("siagaVmHigh")} />
          <Field label="Aturan 1 · % kontra minimal" {...field("siagaKontraHigh")} />
          <Field label="Aturan 2 · VM minimal" {...field("siagaVmMid")} />
          <Field label="Aturan 2 · % kontra minimal" {...field("siagaKontraMid")} />
        </div>
      </fieldset>

      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton>Simpan ambang</SubmitButton>
      </div>
    </form>
  );
}

export function FourEyesForm({ enabled, version }: { enabled: boolean; version: number }) {
  const [state, action] = useActionState(saveFourEyesAction, {});
  useResultToast(state);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="version" value={version} />
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabled}
          className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
        />
        <span>
          <span className="block text-base font-semibold text-fg">Wajibkan prinsip empat mata</span>
          <span className="block text-sm text-fg-muted">
            Brief hanya bisa disetujui oleh orang yang tidak ikut menulis atau mengajukannya.
          </span>
        </span>
      </label>
      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="secondary">Simpan</SubmitButton>
      </div>
    </form>
  );
}

export function SessionForm({
  value,
  version,
}: {
  value: { idleMinutes: number; absoluteHours: number };
  version: number;
}) {
  const [state, action] = useActionState(saveSessionAction, {});
  useResultToast(state);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="version" value={version} />
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <Field
          label="Keluar otomatis bila tidak aktif (menit)"
          name="idleMinutes"
          type="number"
          min={5}
          max={240}
          step={1}
          required
          defaultValue={value.idleMinutes}
        />
        <Field
          label="Batas maksimal satu sesi (jam)"
          name="absoluteHours"
          type="number"
          min={1}
          max={24}
          step={1}
          required
          defaultValue={value.absoluteHours}
        />
      </div>
      <FormError state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="secondary">Simpan batas sesi</SubmitButton>
      </div>
    </form>
  );
}
