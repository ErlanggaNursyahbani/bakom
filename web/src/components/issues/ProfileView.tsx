import Link from "next/link";
import { Download, FileText, Network, RotateCcw } from "lucide-react";
import { BarList, ButtonLink, Chip, buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import { ACTOR_KIND_LABEL, type ActorEntry, type ActorMatch } from "./actorDb";
import { ISSUE_MARK, RiskChip, STANCE_MARK, StanceChip, profileHref } from "./ActorNetwork";
import { hrefWith, type QueryState } from "./model";
import type { Block, Cell, ProfileReport } from "./profile";
import { EGO_H, EGO_W } from "./profileHtml";
import { layoutEgo } from "./sna";

function CellView({ c }: { c: Cell }) {
  return typeof c === "string" ? (
    <>{c}</>
  ) : (
    <a href={c.href} target="_blank" rel="noopener noreferrer" className="text-fg underline decoration-line-strong underline-offset-2 hover:decoration-current">
      {c.text}
    </a>
  );
}

function Ego({ r }: { r: ProfileReport }) {
  const nodes = layoutEgo(r.ego.centre, r.ego.neighbours, EGO_W, EGO_H);
  const [c, ...ring] = nodes;
  const fill = (n: (typeof nodes)[number]) => (n.kind === "actor" ? STANCE_MARK[n.stance ?? "netral"] : ISSUE_MARK);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${EGO_W} ${EGO_H}`} className="my-2 block h-auto w-[560px] max-w-none" role="img" aria-label={`Jaringan ego ${r.actor.name}: ${ring.map((n) => n.label).join(", ")}`}>
        {ring.map((n) => (
          <line key={`l${n.id}`} x1={c.x} y1={c.y} x2={n.x} y2={n.y} stroke={fill(n)} strokeOpacity={0.5} strokeWidth={1.5} />
        ))}
        {nodes.map((n) => (
          <g key={n.id}>
            <title>{n.label}</title>
            {n.kind !== "actor" ? (
              <rect
                x={n.x - n.r}
                y={n.y - n.r}
                width={2 * n.r}
                height={2 * n.r}
                rx={4}
                fill={n.kind === "topic" ? "var(--surface)" : fill(n)}
                stroke={n.kind === "topic" ? fill(n) : undefined}
                strokeWidth={2}
              />
            ) : (
              <circle cx={n.x} cy={n.y} r={n.r} fill={fill(n)} stroke={n === c ? "var(--gold)" : "var(--surface)"} strokeWidth={n === c ? 3 : 1.5} />
            )}
            {n.labelAt && (
              <text x={n.labelAt.x} y={n.labelAt.y} textAnchor={n.labelAt.anchor} className="fill-fg font-display text-[12px] font-bold" style={{ paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 3 }}>
                {n.labelAt.text}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function BlockView({ b, r }: { b: Block; r: ProfileReport }) {
  switch (b.t) {
    case "p":
      return (
        <p className="text-sm text-fg-muted">
          {b.label && <span className="font-semibold text-fg">{b.label}: </span>}
          {b.text}
        </p>
      );
    case "kv":
      return (
        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          {b.rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-fg-subtle">{k}</dt>
              <dd className="text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      );
    case "table":
      return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-line-strong text-left">
                {b.head.map((h) => (
                  <th key={h} scope="col" className="label-caps py-1.5 pr-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, i) => (
                <tr key={i} className="border-b border-line align-top last:border-b-0">
                  {row.map((c, j) => (
                    <td key={j} className={cn("py-1.5 pr-3", j === 0 ? "text-fg" : "text-fg-muted")}>
                      <CellView c={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "list":
      return (
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted marker:text-fg-subtle">
          {b.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      );
    case "gap":
      return (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-line-strong bg-sunken/60 px-3 py-2 text-sm text-fg-muted">
          <span className="font-display font-extrabold text-fg">Celah data · </span>
          {b.text}
        </p>
      );
    case "bars":
      return (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-fg-subtle">{b.label}</p>
          <BarList label={b.label} items={b.items.map((i) => ({ key: i.label, label: i.label, value: i.value }))} />
        </div>
      );
    case "ego":
      return <Ego r={r} />;
  }
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-md)] bg-sunken/70 px-3 py-2.5">
      <dt className="text-xs font-semibold text-fg-subtle">{label}</dt>
      <dd className="num mt-0.5 text-xl font-bold text-fg">{value}</dd>
      {hint && <dd className="truncate text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

/** Profile card + the 19-section report (same model as the HTML/PDF download). */
export function ProfileView({ report, sp, snaHref, registerDate }: { report: ProfileReport; sp: QueryState; snaHref: string; registerDate: string | null }) {
  const a = report.actor;
  const dl = (format: "html" | "pdf") => hrefWith("/api/isu/profil", sp, { q: a.name, format, item: null, sort: null, urut: null, step: null });
  const s = report.sentiment;
  return (
    <article aria-labelledby="profil-nama" className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="eyebrow mb-1">Profil aktor · {ACTOR_KIND_LABEL[a.kind]}</p>
          <h3 id="profil-nama" className="font-display text-xl font-black text-fg">
            {a.name}
          </h3>
          <p className="mt-0.5 text-sm text-fg-muted">{a.role}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <StanceChip actor={a} />
            <RiskChip actor={a} />
            {a.slug && (
              <Link href={`/kl/${a.slug}`} className="text-sm font-semibold text-fg underline decoration-line-strong underline-offset-2 hover:decoration-current">
                Halaman K/L Watch
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={dl("pdf")} className={buttonClass("primary", "sm")}>
            <Download aria-hidden className="size-4" /> Unduh PDF
          </a>
          <a href={dl("html")} className={buttonClass("secondary", "sm")}>
            <FileText aria-hidden className="size-4" /> HTML
          </a>
          <ButtonLink href={snaHref} variant="secondary" size="sm" scroll={false}>
            <Network aria-hidden className="size-4" /> Sorot di SNA
          </ButtonLink>
          <ButtonLink href={`${hrefWith("/isu", sp, { q: null })}#profiling`} variant="ghost" size="sm" scroll={false}>
            <RotateCcw aria-hidden className="size-4" /> Profil baru
          </ButtonLink>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Sebutan berita" value={fmtNumber(a.mentions)} hint={report.windowLabel} />
        <Stat label="Pernyataan" value={fmtNumber(a.statements)} hint={registerDate ? `Register ${fmtDate(registerDate, "d MMM")}` : "Belum ada register"} />
        <Stat
          label="Net sentimen berita"
          value={s ? fmtSigned(s.net, { digits: 0 }) : "—"}
          hint={s ? `${fmtNumber(s.labelled)} artikel · ${s.interim ? "sebagian interim" : "Label Jev"}` : "Belum ada label"}
        />
        <Stat label="Isu terkait" value={fmtNumber(a.issues.length)} hint={a.issues[0]?.label} />
        <Stat label="Relasi" value={fmtNumber(report.ego.neighbours.length)} hint="isu + aktor disebut bersama" />
      </dl>

      <details open className="group rounded-[var(--radius-lg)] border border-line bg-surface">
        <summary className="flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-lg)] px-4 py-3 font-display font-extrabold text-fg hover:bg-accent-soft">
          <span>{report.title} · 19 bagian</span>
          <span className="meta">{fmtNumber(report.gaps.length)} celah data</span>
        </summary>
        <div className="grid border-t border-line lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label="Daftar isi laporan" className="hidden border-r border-line p-3 lg:block">
            <ol className="space-y-0.5 text-sm">
              {report.sections.map((sec) => (
                <li key={sec.id}>
                  <a href={`#pr-${sec.id}`} className="block rounded-[var(--radius-sm)] px-2 py-1 text-fg-muted hover:bg-accent-soft hover:text-fg">
                    <span className="num text-xs text-fg-subtle">{sec.no ?? "·"}</span> {sec.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="max-h-[70vh] space-y-6 overflow-y-auto p-4 md:p-5" tabIndex={0} aria-label="Isi laporan profil">
            {report.sections.map((sec) => (
              <section key={sec.id} id={`pr-${sec.id}`} aria-labelledby={`prh-${sec.id}`} className="scroll-mt-4 space-y-2.5">
                <h4 id={`prh-${sec.id}`} className="flex flex-wrap items-baseline gap-x-2 font-display text-md font-black text-fg">
                  {sec.no !== null && <span className="num text-accent-fg">{sec.no}.</span>}
                  {sec.title}
                  {sec.confidence && (
                    <Chip tone={sec.confidence === "Tinggi" ? "positive" : sec.confidence === "Sedang" ? "gold" : "neutral"}>Kepercayaan {sec.confidence}</Chip>
                  )}
                </h4>
                {sec.blocks.map((b, i) => (
                  <BlockView key={i} b={b} r={report} />
                ))}
              </section>
            ))}
          </div>
        </div>
      </details>
    </article>
  );
}

/** Typed name matched several actors, or none: list them as links (suggestions only, never a guess). */
export function ProfileMatchList({ query, match, sp }: { query: string; match: Exclude<ActorMatch, { kind: "found" }>; sp: QueryState }) {
  const list: ActorEntry[] = match.kind === "ambiguous" ? match.candidates : match.suggestions;
  return (
    <div role="status" className="space-y-3 rounded-[var(--radius-md)] border border-line bg-sunken/60 p-4 text-sm">
      {match.kind === "ambiguous" ? (
        <p className="text-fg">
          Beberapa aktor cocok dengan <span className="font-semibold">“{query}”</span>. Pilih satu:
        </p>
      ) : (
        <p className="text-fg-muted">
          <span className="font-semibold text-fg">“{query}”</span> tidak ada di daftar pejabat, instansi, atau register pernyataan. Profiling hanya
          untuk pejabat dan instansi publik; warga biasa tidak diprofilkan.
          {list.length > 0 && " Mungkin maksud Anda:"}
        </p>
      )}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((a) => (
            <li key={a.key}>
              <Link href={profileHref(sp, a.name)} scroll={false} className={cn(buttonClass("secondary", "sm"), "h-auto py-1.5")}>
                <span className="font-semibold">{a.name}</span>
                <span className="text-xs text-fg-subtle">{ACTOR_KIND_LABEL[a.kind]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
