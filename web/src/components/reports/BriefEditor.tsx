"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Dialog, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { saveBriefAction } from "@/lib/reports/actions";
import type { BriefSection } from "@/lib/reports/template";
import { useEditorDirty, useEditorFlush } from "./EditorContext";
import { Markdown } from "./Markdown";

/** Autosave fires this long after the last keystroke. */
const AUTOSAVE_MS = 8000;

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "error"; message: string; conflict: boolean };

interface Props {
  briefId: string;
  version: number;
  initialSections: BriefSection[];
  /** Workflow buttons (Ajukan) shown in the sticky bar next to "Simpan versi". */
  actions?: ReactNode;
}

const pick = (s: BriefSection[]) => s.map(({ key, heading, body_md }) => ({ key, heading, body_md }));

function newKey(existing: BriefSection[]): string {
  const keys = new Set(existing.map((s) => s.key));
  let n = existing.length + 1;
  while (keys.has(`bagian-${n}`)) n++;
  return `bagian-${n}`;
}

/** Section-by-section Markdown editor with live preview and autosave (each save = new version). */
export function BriefEditor({ briefId, version, initialSections, actions }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const flushRef = useEditorFlush();
  const [sections, setSections] = useState(() => pick(initialSections));
  // Open the first section for editing right away; one section is edited at a time.
  const [editing, setEditing] = useState<string | null>(initialSections[0]?.key ?? null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [baseVersion, setBaseVersion] = useState(version);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(pick(initialSections)));
  const [note, setNote] = useState("");
  const [toDelete, setToDelete] = useState<BriefSection | null>(null);
  // Saves run one at a time against the latest saved version; otherwise an autosave that starts while a
  // manual save (or the submit flush) is in flight would send a stale base version and hit a false conflict.
  const base = useRef(version);
  const saved = useRef(savedJson);
  const inflight = useRef<Promise<boolean> | null>(null);
  const dirty = JSON.stringify(sections) !== savedJson;
  const blocked = status.kind === "error" && status.conflict;
  const [, setSharedDirty] = useEditorDirty();
  useEffect(() => setSharedDirty(dirty), [dirty, setSharedDirty]);

  const save = useCallback(
    async (autosave: boolean): Promise<boolean> => {
      while (inflight.current) await inflight.current;
      const json = JSON.stringify(sections);
      if (autosave && json === saved.current) return true;
      const run = (async () => {
        setStatus({ kind: "saving" });
        const res = await saveBriefAction({
          briefId,
          baseVersion: base.current,
          sections,
          changeNote: autosave ? undefined : note.trim() || undefined,
          autosave,
        });
        if (!res.ok) {
          setStatus({ kind: "error", message: res.error, conflict: !!res.conflict });
          if (!autosave) toast(res.error, "error");
          return false;
        }
        base.current = res.version ?? base.current;
        saved.current = json;
        setBaseVersion(base.current);
        setSavedJson(json);
        setStatus({ kind: "idle" });
        if (!autosave) {
          setNote("");
          toast(res.unchanged ? "Tidak ada perubahan untuk disimpan." : `Tersimpan sebagai versi ${base.current}.`, "success");
        }
        if (!res.unchanged) router.refresh();
        return true;
      })();
      inflight.current = run;
      try {
        return await run;
      } finally {
        inflight.current = null;
      }
    },
    [briefId, note, router, sections, toast],
  );

  // Autosave after a pause in typing; never after a conflict.
  useEffect(() => {
    if (blocked || !dirty) return;
    const t = setTimeout(() => void save(true), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [blocked, dirty, save]);

  // Workflow buttons flush pending edits before submitting.
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = () => save(true);
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (key: string, patch: Partial<BriefSection>) =>
    setSections((all) => all.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  const addSection = () => {
    const key = newKey(sections);
    setSections((all) => [...all, { key, heading: "Bagian baru", body_md: "" }]);
    setEditing(key);
  };

  return (
    <div className="flex flex-col gap-4">
      {blocked && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] bg-negative-soft px-4 py-3 text-sm text-negative-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          <span className="flex-1">{status.kind === "error" && status.message} Salin perubahan Anda sebelum memuat ulang.</span>
          <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
            Muat ulang
          </Button>
        </div>
      )}

      {sections.map((s, i) => (
        <SectionCard
          key={s.key}
          index={i}
          section={s}
          editing={editing === s.key}
          onEdit={() => setEditing(editing === s.key ? null : s.key)}
          onChange={(patch) => update(s.key, patch)}
          onDelete={sections.length > 1 ? () => setToDelete(s) : undefined}
        />
      ))}

      <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} onClick={addSection} className="self-start">
        Tambah bagian
      </Button>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-line bg-surface/95 px-4 py-3 shadow-2 backdrop-blur">
        <SaveStatus status={status} dirty={dirty} version={baseVersion} />
        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="sr-only" htmlFor="change-note">
            Catatan perubahan
          </label>
          <input
            id="change-note"
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan perubahan (opsional)"
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle sm:w-64 sm:flex-none"
          />
          <Button
            size="sm"
            variant={dirty ? "primary" : "secondary"}
            onClick={() => void save(false)}
            loading={status.kind === "saving"}
            disabled={blocked}
          >
            Simpan versi
          </Button>
          {actions}
        </div>
      </div>

      <Dialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Hapus bagian ini?"
        description={toDelete ? `"${toDelete.heading || "Tanpa judul"}" akan hilang dari versi berikutnya. Versi lama tetap ada di riwayat.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const key = toDelete?.key;
                setSections((all) => all.filter((x) => x.key !== key));
                setToDelete(null);
              }}
            >
              Hapus bagian
            </Button>
          </>
        }
      />
    </div>
  );
}

function SaveStatus({ status, dirty, version }: { status: Status; dirty: boolean; version: number }) {
  let icon = <Check aria-hidden className="size-4 text-positive-fg" />;
  let text = `Tersimpan · versi ${version}`;
  if (status.kind === "saving") {
    icon = <LoaderCircle aria-hidden className="size-4 animate-spin text-fg-subtle" />;
    text = "Menyimpan…";
  } else if (status.kind === "error") {
    icon = <CircleAlert aria-hidden className="size-4 text-negative-fg" />;
    text = status.message;
  } else if (dirty) {
    icon = <Pencil aria-hidden className="size-4 text-gold-fg" />;
    text = "Perubahan belum disimpan — simpan otomatis sebentar lagi";
  }
  return (
    <p role="status" aria-live="polite" className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg-muted">
      {icon}
      <span className="truncate">{text}</span>
    </p>
  );
}

interface SectionCardProps {
  index: number;
  section: BriefSection;
  editing: boolean;
  onEdit: () => void;
  onChange: (patch: Partial<BriefSection>) => void;
  onDelete?: () => void;
}

function SectionCard({ index, section, editing, onEdit, onChange, onDelete }: SectionCardProps) {
  const id = useId();
  return (
    <article
      aria-labelledby={`${id}-h`}
      className={cn("rounded-[var(--radius-md)] border bg-surface p-4 shadow-1 md:p-6", editing ? "border-line-strong" : "border-line")}
    >
      <header className="mb-3 flex items-start gap-3">
        <span className="num mt-0.5 text-xs font-bold text-fg-subtle" aria-hidden>
          {String(index + 1).padStart(2, "0")}
        </span>
        <h2 id={`${id}-h`} className="min-w-0 flex-1 text-md font-bold text-balance text-fg">
          {section.heading || <span className="text-fg-subtle">Tanpa judul</span>}
        </h2>
        <div className="flex shrink-0 gap-1">
          {onDelete && editing && (
            <Button size="sm" variant="ghost" onClick={onDelete} aria-label={`Hapus bagian ${section.heading}`}>
              <Trash2 aria-hidden className="size-4" />
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={onEdit}
            aria-expanded={editing}
            icon={editing ? <Check aria-hidden className="size-4" /> : <Pencil aria-hidden className="size-4" />}
          >
            <span className="max-sm:sr-only">{editing ? "Selesai" : "Ubah"}</span>
          </Button>
        </div>
      </header>

      {editing ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-title`} className="text-sm font-semibold text-fg-muted">
              Judul bagian
            </label>
            <input
              id={`${id}-title`}
              value={section.heading}
              maxLength={300}
              onChange={(e) => onChange({ heading: e.target.value })}
              className="h-10 rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-base text-fg"
            />
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-body`} className="text-sm font-semibold text-fg-muted">
                Isi (Markdown)
              </label>
              <textarea
                id={`${id}-body`}
                value={section.body_md}
                maxLength={50_000}
                onChange={(e) => onChange({ body_md: e.target.value })}
                rows={Math.min(28, Math.max(10, section.body_md.split("\n").length + 2))}
                className="min-h-60 resize-y rounded-[var(--radius-sm)] border border-line-strong bg-surface p-3 text-sm leading-relaxed text-fg"
                aria-describedby={`${id}-hint`}
              />
              <p id={`${id}-hint`} className="text-xs text-fg-subtle">
                **tebal**, _miring_, daftar 1. / -, tabel | a | b |, ### subjudul. HTML tidak dirender.
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-fg-muted" aria-hidden>
                Pratinjau
              </p>
              <div className="min-h-60 rounded-[var(--radius-sm)] bg-sunken/60 p-4" aria-label="Pratinjau bagian">
                <Markdown source={section.body_md} />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <Markdown source={section.body_md} />
      )}
    </article>
  );
}
