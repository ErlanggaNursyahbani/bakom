import Link from "next/link";
import { ArrowRight, ChevronRight, RotateCcw } from "lucide-react";
import { SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import {
  CLUSTERS,
  DEPUTI,
  UNITS,
  type OrgUnit,
  type UnitKey,
} from "@/lib/org/units";

type HrefFor = (unit: UnitKey | null) => string;

const PDF_NOTE =
  "Nama, scope dan horizon lima unit: PDF “Divisi Strategis Komunikasi & Public Relations” hal. 6–12 (§3.2–3.6). Peran kepala divisi di PDF dijalankan langsung oleh Deputi I · Head of Strategy. Semua posisi ditampilkan sebagai jabatan, tanpa nama orang.";

/** Coloured identity dot of a unit (always next to its name). */
export function UnitDot({
  unit,
  className,
}: {
  unit: OrgUnit;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ background: unit.color }}
    />
  );
}

const nodeCls =
  "block rounded-[var(--radius-md)] border px-4 py-3 transition-[background-color,border-color,box-shadow] duration-[var(--dur-fast)] hover:border-accent-line hover:bg-accent-soft";
const nodeState = (active: boolean) =>
  active
    ? "border-accent-line bg-accent-soft shadow-[var(--glow)]"
    : "border-line bg-surface";

/** Deputi I on top, five units in two clusters below. Each node filters the matrix. */
export function OrgTree({
  open,
  openByUnit,
  active,
  hrefFor,
}: {
  open: number;
  openByUnit: Record<UnitKey, number>;
  active: UnitKey | null;
  hrefFor: HrefFor;
}) {
  return (
    <SectionPanel
      title="Struktur Deputi I · lima unit melapor langsung ke Deputi I"
      description="Klik Deputi I atau satu unit untuk menyaring matriks penugasan."
    >
      <div className="flex flex-col items-center">
        <Link
          href={hrefFor(null)}
          aria-current={active === null ? "true" : undefined}
          className={cn(
            nodeCls,
            nodeState(active === null),
            "w-full max-w-md text-center",
          )}
        >
          <span className="block font-display text-lg font-black text-fg">
            {DEPUTI.title}
          </span>
          <span className="block text-sm text-fg-muted">{DEPUTI.bidang}</span>
          <span className="mt-0.5 block font-display text-sm font-extrabold text-accent-fg">
            {DEPUTI.role}
          </span>
          <span className="mt-2 block text-sm text-fg-muted">
            Accountable seluruh aksi ·{" "}
            <span className="num font-bold text-fg">{fmtNumber(open)}</span>{" "}
            aksi terbuka
          </span>
        </Link>
        <span aria-hidden className="h-5 w-px bg-line-strong" />
      </div>
      <div className="grid gap-3 border-t border-line-strong pt-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {CLUSTERS.map((c) => {
          const units = UNITS.filter((u) => u.cluster === c.key);
          return (
            <div
              key={c.key}
              className="min-w-0 rounded-[var(--radius-lg)] bg-sunken/70 p-3"
            >
              <p className="mb-3 px-1">
                <span className="font-display text-sm font-black text-fg">
                  {c.name}
                </span>
                <span className="text-sm text-fg-subtle"> · {c.note}</span>
              </p>
              <ul
                className={cn(
                  "grid gap-2",
                  units.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2",
                )}
              >
                {units.map((u) => (
                  <li key={u.key} className="min-w-0">
                    <Link
                      href={hrefFor(u.key)}
                      aria-current={active === u.key ? "true" : undefined}
                      className={cn(
                        nodeCls,
                        nodeState(active === u.key),
                        "flex h-full flex-col gap-1",
                      )}
                    >
                      <span className="flex items-center gap-2 text-xs font-bold text-fg-subtle">
                        <UnitDot unit={u} />
                        <span>
                          Unit <span className="num">{u.no}</span>
                        </span>
                      </span>
                      <span className="font-display text-sm leading-snug font-black text-fg">
                        {u.name}
                      </span>
                      {u.alt && (
                        <span className="text-xs text-fg-subtle">{u.alt}</span>
                      )}
                      <span className="text-sm text-fg-muted">{u.focus}</span>
                      <span className="mt-auto flex flex-wrap items-center justify-between gap-x-2 pt-1 text-xs text-fg-subtle">
                        <span>{u.horizon}</span>
                        <span className="num font-bold text-fg-muted">
                          {fmtNumber(openByUnit[u.key])} tugas
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-fg-subtle">{PDF_NOTE}</p>
    </SectionPanel>
  );
}

const TICKS = [0, 3, 6, 12, 18, 24];
const pct = (m: number) => `${(m / 24) * 100}%`;

/** Horizon of each unit on a 0–24 month axis (bars, no chart library). */
function HorizonChart() {
  return (
    <figure className="min-w-0">
      <figcaption className="sr-only">
        Horizon kerja per unit, 0 sampai 24 bulan:{" "}
        {UNITS.map((u) => `${u.short} ${u.horizon}`).join("; ")}.
      </figcaption>
      <div aria-hidden className="space-y-2.5">
        {UNITS.map((u) => (
          <div
            key={u.key}
            className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[13.5rem_minmax(0,1fr)_9.5rem]"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg-muted">
              <UnitDot unit={u} />
              <span className="truncate">{u.short}</span>
            </span>
            <span className="relative h-3 rounded-full bg-sunken">
              {TICKS.map((m) => (
                <i
                  key={m}
                  className="absolute inset-y-0 w-px bg-line"
                  style={{ left: pct(m) }}
                />
              ))}
              <b
                className={cn(
                  "absolute inset-y-0 rounded-full",
                  u.ongoing && "opacity-55",
                )}
                style={{
                  left: pct(u.span[0]),
                  width: pct(u.span[1] - u.span[0]),
                  background: u.color,
                }}
              />
            </span>
            <span className="col-start-2 text-xs text-fg-subtle sm:col-start-auto">
              {u.horizon}
            </span>
          </div>
        ))}
        <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 sm:grid-cols-[13.5rem_minmax(0,1fr)_9.5rem]">
          <span />
          <span className="relative h-4">
            {TICKS.map((m) => (
              <em
                key={m}
                className="num absolute -translate-x-1/2 text-xs text-fg-subtle not-italic first:translate-x-0 last:-translate-x-full"
                style={{ left: pct(m) }}
              >
                {m}
              </em>
            ))}
          </span>
          <span className="hidden text-xs text-fg-subtle sm:block">bulan</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-fg-subtle">
        Bar pudar = kerja berkelanjutan sepanjang horizon.
      </p>
    </figure>
  );
}

/** Unit reference cards (scope, contoh deliverable, Intinya) plus the horizon diagram. */
export function UnitsSection({
  openByUnit,
  hrefFor,
}: {
  openByUnit: Record<UnitKey, number>;
  hrefFor: HrefFor;
}) {
  return (
    <section aria-labelledby="org-units" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="org-units" className="font-display text-md font-black text-fg">
          Unit: scope, horizon &amp; deliverable
        </h2>
        <p className="meta">PDF hal. 6–12</p>
      </div>
      <SectionPanel
        title="Horizon kerja"
        headingLevel={3}
        description="Seberapa jauh ke depan tiap unit bekerja."
      >
        <HorizonChart />
      </SectionPanel>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {UNITS.map((u) => (
          <li
            key={u.key}
            id={`unit-${u.key}`}
            className={cn(
              "flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-line bg-panel p-4 shadow-1 md:p-5",
              // 3 + 2 on wide screens, 2 + 2 + 1 (full) on tablets: no empty slot
              u.no <= 3 ? "xl:col-span-2" : "xl:col-span-3",
              u.no === 5 && "md:col-span-2",
            )}
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="num inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-sm font-bold text-fg"
              >
                {u.no}
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-md leading-snug font-black text-fg">
                  {u.name}
                </h3>
                <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
                  <UnitDot unit={u} className="size-2" />
                  Unit {u.no} ·{" "}
                  {u.cluster === "strategi" ? "Strategi" : "Sistem Komunikasi"}{" "}
                  · PDF §{u.pdf}
                  {u.alt ? ` · ${u.alt}` : ""}
                </p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-fg-subtle">Fokus</dt>
              <dd className="text-fg">{u.focus}</dd>
              <dt className="text-fg-subtle">Horizon</dt>
              <dd className="text-fg">{u.horizon}</dd>
              <dt className="text-fg-subtle">Deliverable kunci</dt>
              <dd className="font-semibold text-fg">{u.keyDeliverable}</dd>
            </dl>
            <p className="mt-4 text-sm text-pretty text-fg-muted">
              <span className="font-display font-extrabold text-fg">
                Intinya{" "}
              </span>
              {u.inti}
            </p>
            <details className="group mt-3 rounded-[var(--radius-md)] bg-sunken/70">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 text-sm font-semibold text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
                Scope &amp; contoh deliverable
                <ChevronRight
                  aria-hidden
                  className="size-4 transition-transform duration-[var(--dur-fast)] group-open:rotate-90"
                />
              </summary>
              <div className="space-y-3 px-3 pb-3 text-sm text-fg-muted">
                <div>
                  <h4 className="label-caps mb-1">Scope</h4>
                  <ul className="list-disc space-y-1 pl-5 marker:text-fg-subtle">
                    {u.scope.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="label-caps mb-1">Contoh deliverable</h4>
                  <ul className="list-disc space-y-1 pl-5 marker:text-fg-subtle">
                    {u.deliverables.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>
            <Link
              href={hrefFor(u.key)}
              className="mt-auto inline-flex min-h-10 items-center gap-1 self-start pt-3 text-sm font-semibold text-accent-fg underline-offset-4 hover:underline"
            >
              Lihat <span className="num">{fmtNumber(openByUnit[u.key])}</span>{" "}
              tugas terbuka
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Alur kerja · strategis → taktis → kembali lagi" (PDF hal. 13), static. */
export function WorkFlow() {
  const well = "min-w-0 rounded-[var(--radius-lg)] bg-sunken/70 p-4";
  return (
    <SectionPanel
      title="Alur kerja · strategis → taktis → kembali lagi"
      meta="PDF hal. 13"
    >
      <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className={well}>
          <p className="font-display text-sm font-black text-accent-fg">
            Divisi Strategis · horizon 3–24 bulan
          </p>
          <p className="mt-1 font-display font-extrabold text-fg">
            Menghasilkan
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted marker:text-fg-subtle">
            <li>Kerangka narasi dan message house</li>
            <li>Rencana dan kalender komunikasi</li>
            <li>Protokol koordinasi</li>
            <li>KPI dan laporan dampak</li>
          </ul>
        </div>
        <div className="flex items-center justify-center gap-2 px-2 text-center text-sm text-fg-muted md:flex-col">
          <ArrowRight
            aria-hidden
            className="size-5 rotate-90 text-accent-fg md:rotate-0"
          />
          <span className="max-w-[12rem]">
            <span className="font-semibold text-fg">Output strategis</span> =
            input wajib divisi taktis
          </span>
        </div>
        <div className={well}>
          <p className="font-display text-sm font-black text-gold-fg">
            Divisi Taktis · pelaksana aktivitas taktis
          </p>
          <p className="mt-1 font-display font-extrabold text-fg">
            Menjalankan dan mengamati
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted marker:text-fg-subtle">
            <li>Menjalankan arahan strategis</li>
            <li>Mengumpulkan insight dari lapangan</li>
            <li>Mengembalikan insight ke divisi strategis</li>
          </ul>
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-accent-soft px-4 py-3 text-sm text-fg-muted">
        <RotateCcw
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-accent-fg"
        />
        <span>
          <span className="font-semibold text-fg">Insight lapangan</span> wajib
          kembali untuk penyesuaian arah. Di dashboard: status{" "}
          <span className="font-semibold text-fg">Selesai</span> di matriks,
          lalu temuannya masuk ke Daily Brief berikutnya.
        </span>
      </p>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
        {[
          [
            "Rapat koordinasi",
            "Mingguan atau dua mingguan antara divisi strategis dan taktis (sangat disarankan).",
          ],
          [
            "Owner jelas",
            "Setiap deliverable strategis memiliki owner yang jelas.",
          ],
          [
            "Review cycle teratur",
            "Setiap deliverable ditinjau dalam siklus yang teratur.",
          ],
        ].map(([t, d]) => (
          <div key={t}>
            <dt className="font-display font-extrabold text-fg">{t}</dt>
            <dd className="mt-0.5 text-fg-muted">{d}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 border-t border-line pt-3 text-sm text-pretty text-fg-muted">
        <span className="font-display font-extrabold text-fg">Intinya </span>
        Strategi dan pelaksanaan membentuk satu lingkaran: arah turun, insight
        naik, lalu arah disesuaikan.
      </p>
    </SectionPanel>
  );
}
