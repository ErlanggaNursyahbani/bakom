"use client";

import { useEffect, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Search } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { PROFILE_QUERY_MAX, PROFILE_QUERY_MIN } from "./actorDb";

/** The steps the server runs for a profile (old COMINT "progres bertahap"), shown while the page loads. */
const STAGES = [
  ["Mengumpulkan sumber", "Register pernyataan, berita pipeline, sentimen kurasi"],
  ["Disambiguasi & identitas", "Mencocokkan nama ke daftar pejabat & instansi"],
  ["Analisis sentimen & narasi", "Label Jev per artikel, subtema pernyataan"],
  ["Pemetaan jaringan (SNA)", "Isu dan aktor yang disebut bersama"],
  ["Penilaian risiko", "Porsi KONTRA × volume sebutan"],
  ["Menyusun laporan Profiling", "19 bagian, celah data ditandai"],
] as const;
const STAGE_MS = 280;
const HINT = "Hasil: Profiling Report 19 bagian · unduh HTML/PDF.";
const TOO_SHORT = "Isi nama aktor/akun dulu (min. 2 huruf).";

/**
 * "Profiling aktor": one input + one button. Submitting puts the name in ?q= (the server resolves, audits and renders
 * the profile into `children`), so Cmd-K links and the actor table open the same view.
 */
export function ProfilingBox({
  initialQuery,
  names,
  canProfile,
  children,
}: {
  initialQuery: string;
  /** Actor names for the input's suggestions. */
  names: string[];
  canProfile: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [value, setValue] = useState(initialQuery);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [stage, setStage] = useState(0);
  const ids = { input: useId(), hint: useId(), list: useId() };

  // The page keys this component on ?q=, so a new query from Cmd-K or a table row resets the input.
  useEffect(() => {
    if (!pending || prefersReducedMotion()) return;
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), STAGE_MS);
    return () => clearInterval(t);
  }, [pending]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = value.replace(/\s+/g, " ").trim();
    if (q.length < PROFILE_QUERY_MIN) return setError(TOO_SHORT);
    setError(null);
    setStage(0);
    const next = new URLSearchParams(sp.toString());
    next.set("q", q);
    next.delete("item");
    start(() => router.push(`/isu?${next.toString()}#profiling`, { scroll: false }));
  }

  if (!canProfile) {
    return (
      <p className="rounded-[var(--radius-md)] border border-line bg-sunken/60 px-4 py-3 text-sm text-fg-muted">
        Profiling aktor tersedia untuk peran Analyst, Admin dan Super Admin. Database aktor dan peta jaringan di bawah tetap bisa dibaca.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <form role="search" onSubmit={submit} noValidate className="flex flex-col gap-2 sm:flex-row" aria-label="Profiling aktor">
        <label htmlFor={ids.input} className="sr-only">
          Nama aktor, akun, atau tokoh
        </label>
        <input
          id={ids.input}
          name="q"
          list={ids.list}
          autoComplete="off"
          value={value}
          maxLength={PROFILE_QUERY_MAX}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Nama pejabat atau instansi, mis. Menteri Kehutanan, BNPB"
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.hint}
          className={cn(
            "h-11 w-full min-w-0 sm:flex-1 rounded-[var(--radius-md)] border bg-surface px-3.5 text-base text-fg placeholder:text-fg-subtle",
            "transition-colors duration-[var(--dur-fast)] hover:border-accent-line focus:border-accent-line",
            error ? "border-negative" : "border-line-strong",
          )}
        />
        <datalist id={ids.list}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <Button type="submit" icon={<Search aria-hidden className="size-4" />} loading={pending} className="h-11 shrink-0">
          Profiling
        </Button>
      </form>
      <p id={ids.hint} aria-live="polite" className={cn("text-sm", error ? "font-semibold text-negative-fg" : "text-fg-subtle")}>
        {error ?? HINT}
      </p>

      {pending && (
        <div className="rounded-[var(--radius-md)] border border-line bg-sunken/60 p-4" aria-live="polite">
          <div
            role="progressbar"
            aria-label="Progres profiling"
            aria-valuetext={STAGES[stage][0]}
            className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface"
          >
            <span
              className="block h-full origin-left rounded-full bg-accent transition-transform duration-[var(--dur-normal)]"
              style={{ transform: `scaleX(${(stage + 0.5) / STAGES.length})` }}
            />
          </div>
          <ol className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {STAGES.map(([label, detail], i) => (
              <li key={label} className={cn("flex items-start gap-2.5 text-sm", i > stage && "opacity-60")}>
                <span
                  aria-hidden
                  className={cn(
                    "num mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold",
                    i < stage ? "bg-brand text-on-brand" : i === stage ? "bg-accent-soft text-accent-fg ring-1 ring-accent-line" : "bg-surface text-fg-subtle",
                  )}
                >
                  {i < stage ? <Check className="size-3" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-fg">{label}</span>
                  <span className="block text-xs text-fg-subtle">{detail}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {!pending && children}
    </div>
  );
}
