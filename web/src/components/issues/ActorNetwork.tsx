import Link from "next/link";
import { Chip, EmptyState, SectionLegend, Table, type ChipTone, type Column } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { ACTOR_KIND_LABEL, RISK_LABEL, filterActorDb, issueOptions, type ActorDbFilters, type ActorEntry, type KlEdge, type RiskBand } from "./actorDb";
import { STANCES, type Stance } from "./actors";
import { hrefWith, type QueryState } from "./model";
import { layoutSna, type SnaEdge, type SnaNode } from "./sna";

export const STANCE_SHORT_UP: Record<Stance, string> = { pro: "PRO", netral: "NETRAL", kontra: "KONTRA" };
export const STANCE_TONE: Record<Stance, ChipTone> = { kontra: "negative", netral: "gold", pro: "positive" };
export const STANCE_MARK: Record<Stance, string> = { kontra: "var(--negative)", netral: "var(--gold)", pro: "var(--positive)" };
export const RISK_TONE: Record<RiskBand, ChipTone> = { tinggi: "negative", sedang: "gold", rendah: "neutral" };
export const ISSUE_MARK = "var(--blue)";
/** PRO / NETRAL / KONTRA order of the old COMINT filter. */
const FILTER_STANCES: Stance[] = ["pro", "netral", "kontra"];

export function StanceChip({ actor }: { actor: Pick<ActorEntry, "stance" | "statements"> }) {
  return (
    <Chip tone={STANCE_TONE[actor.stance]} dot>
      <span title={actor.statements === 0 ? "Belum ada pernyataan di register" : undefined}>{STANCE_SHORT_UP[actor.stance]}</span>
    </Chip>
  );
}

export function RiskChip({ actor }: { actor: Pick<ActorEntry, "risk"> }) {
  if (!actor.risk) return <span className="text-sm text-fg-subtle" title="Belum ada pernyataan di register">Belum dinilai</span>;
  return (
    <Chip tone={RISK_TONE[actor.risk.band]} title={`Skor risiko ${actor.risk.score}/100`}>
      {RISK_LABEL[actor.risk.band]} · <span className="num">{fmtNumber(actor.risk.score)}</span>
    </Chip>
  );
}

/** Link that opens an actor's profile in the box at the top, keeping the date and filters. */
export function profileHref(sp: QueryState, name: string): string {
  return `${hrefWith("/isu", sp, { q: name, item: null })}#profiling`;
}

function FilterChips({ label, options, current, param, sp }: { label: string; options: { value: string | null; label: string; n: number }[]; current: string | null; param: string; sp: QueryState }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 items-center gap-3">
      <span className="w-24 shrink-0 text-sm font-semibold text-fg-muted lg:w-auto">{label}</span>
      <ul className="-my-1 flex gap-1.5 overflow-x-auto py-1">
        {options.map((o) => {
          const on = current === o.value;
          return (
            <li key={o.value ?? "semua"}>
              <Link
                href={`${hrefWith("/isu", sp, { [param]: o.value })}#database`}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold whitespace-nowrap md:h-8",
                  "transition-colors duration-[var(--dur-fast)]",
                  on ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-fg-muted hover:border-accent-line hover:bg-accent-soft hover:text-fg",
                )}
              >
                {o.label}
                <span className={cn("num text-xs", on ? "text-on-brand" : "text-fg-subtle")}>{fmtNumber(o.n)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "Isu besar" and PRO / NETRAL / KONTRA filters; counts are faceted on the other filter. */
export function ActorFilters({ actors, filters, sp }: { actors: ActorEntry[]; filters: ActorDbFilters; sp: QueryState }) {
  const byIssue = filterActorDb(actors, { ...filters, stance: null });
  const byStance = filterActorDb(actors, { ...filters, issue: null });
  return (
    <nav aria-label="Filter aktor" className="flex flex-col gap-3">
      <FilterChips
        label="Isu besar"
        param="isu"
        current={filters.issue}
        sp={sp}
        options={[{ value: null, label: "Semua isu", n: byStance.length }, ...issueOptions(byStance).map((o) => ({ value: o.key, label: o.label, n: o.n }))]}
      />
      <FilterChips
        label="Klasifikasi"
        param="sikap"
        current={filters.stance}
        sp={sp}
        options={[
          { value: null, label: "Semua", n: byIssue.length },
          ...FILTER_STANCES.map((s) => ({ value: s, label: STANCE_SHORT_UP[s], n: byIssue.filter((a) => a.stance === s).length })),
        ]}
      />
    </nav>
  );
}

/** "Database aktor": one row per actor; a row opens its profile (when the viewer may profile). */
export function ActorTable({ rows, sp, sort, canProfile, current }: { rows: ActorEntry[]; sp: QueryState; sort: string | null; canProfile: boolean; current: string | null }) {
  const columns: Column<ActorEntry>[] = [
    {
      key: "aktor",
      header: "Aktor (jenis)",
      render: (a) => (
        <span className="flex min-w-0 flex-col">
          <span className="flex flex-wrap items-center gap-2 font-semibold text-fg">
            {!canProfile && a.slug ? (
              <Link href={`/kl/${a.slug}`} className="underline decoration-line-strong underline-offset-2 hover:decoration-current">
                {a.name}
              </Link>
            ) : (
              a.name
            )}
            {a.key === current && <Chip tone="accent">Dibuka</Chip>}
          </span>
          <span className="line-clamp-1 text-xs text-fg-subtle">
            {ACTOR_KIND_LABEL[a.kind]} · {a.role}
          </span>
        </span>
      ),
      sortValue: (a) => a.name,
    },
    { key: "klasifikasi", header: "Klasifikasi", render: (a) => <StanceChip actor={a} />, sortValue: (a) => STANCES.indexOf(a.stance) },
    {
      key: "isu",
      header: "Isu besar",
      className: "hidden md:table-cell",
      render: (a) =>
        a.issues.length > 0 ? (
          <span className="text-sm text-fg">
            {a.issues[0].label}
            {a.issues.length > 1 && <span className="text-fg-subtle"> +{fmtNumber(a.issues.length - 1)}</span>}
          </span>
        ) : (
          <span className="text-fg-subtle" title="Belum terhubung ke isu">—</span>
        ),
      sortValue: (a) => a.issues[0]?.label ?? null,
    },
    { key: "risiko", header: "Risiko", render: (a) => <RiskChip actor={a} />, sortValue: (a) => a.risk?.score ?? null },
    {
      key: "pengaruh",
      header: "Pengaruh",
      align: "right",
      render: (a) => <span className="num">{fmtNumber(a.mentions)}</span>,
      sortValue: (a) => a.mentions,
    },
    {
      key: "relasi",
      header: "Relasi",
      align: "right",
      className: "hidden sm:table-cell",
      render: (a) => <span className="num">{fmtNumber(a.issues.length)}</span>,
      sortValue: (a) => a.issues.length,
    },
  ];
  return (
    <>
      <ul aria-label="Database aktor" className="max-h-[560px] divide-y divide-line overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface md:hidden">
        {rows.length === 0 && <li className="px-4 py-3 text-sm text-fg-muted">Tidak ada aktor yang cocok. Ubah filter isu atau klasifikasi.</li>}
        {rows.map((a) => {
          const body = (
            <>
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-fg">{a.name}</span>
                  <span className="line-clamp-1 text-xs text-fg-subtle">
                    {ACTOR_KIND_LABEL[a.kind]} · {a.role}
                  </span>
                </span>
                <StanceChip actor={a} />
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-fg-muted">
                <RiskChip actor={a} />
                <span>
                  <span className="num text-fg">{fmtNumber(a.mentions)}</span> sebutan
                </span>
                <span>{a.issues[0] ? `${a.issues[0].label}${a.issues.length > 1 ? ` +${a.issues.length - 1}` : ""}` : "Belum terhubung ke isu"}</span>
              </span>
            </>
          );
          const href = canProfile ? profileHref(sp, a.name) : a.slug ? `/kl/${a.slug}` : null;
          return (
            <li key={a.key} className={cn(a.key === current && "bg-accent-soft")}>
              {href ? (
                <Link href={href} scroll={false} className="flex flex-col gap-2 px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken/60">
                  {body}
                </Link>
              ) : (
                <div className="flex flex-col gap-2 px-4 py-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <Table
        className="hidden md:block"
        caption="Database aktor: klasifikasi, isu besar, risiko, pengaruh (sebutan berita) dan relasi (isu terkait)"
        columns={columns}
        rows={rows}
        rowKey={(a) => a.key}
        rowHref={canProfile ? (a) => profileHref(sp, a.name) : undefined}
        sort={sort}
        sortParam="urut"
        maxHeightClass="max-h-[560px]"
        dense
        empty={<EmptyState description="Tidak ada aktor yang cocok. Ubah filter isu atau klasifikasi." />}
      />
    </>
  );
}

const SNA_W = 1000;
/** Actors drawn on the map (most mentioned + statements); the rest stay in the table. */
export const SNA_LIMIT = 40;

/** Nodes and edges of the actor ↔ issue graph for the filtered actors (the profiled actor is always kept). */
export function snaGraph(
  actors: readonly ActorEntry[],
  current: string | null,
  kl: readonly KlEdge[] = [],
): { nodes: SnaNode[]; edges: SnaEdge[]; shown: ActorEntry[] } {
  const ranked = [...actors].sort((a, b) => b.mentions + b.statements - (a.mentions + a.statements));
  // Each stance gets its share of the map first (KONTRA actors are rarely the most mentioned), then the rest by rank.
  const quota = new Set(STANCES.flatMap((s) => ranked.filter((a) => a.stance === s).slice(0, SNA_LIMIT / STANCES.length)).map((a) => a.key));
  const picked = new Set([...quota, ...ranked.filter((a) => !quota.has(a.key)).slice(0, Math.max(0, SNA_LIMIT - quota.size)).map((a) => a.key)]);
  if (current) picked.add(current);
  const shown = ranked.filter((a) => picked.has(a.key));
  const keys = new Set(shown.map((a) => a.key));
  const kt = kl.filter((e) => e.kind === "topik" && keys.has(e.source));
  const kk = kl.filter((e) => e.kind === "instansi" && keys.has(e.source) && keys.has(e.target));
  const issueEdges = shown.flatMap((a) => a.issues.map((i) => ({ source: a.key, target: `issue:${i.key}`, weight: i.statements + i.articles })));
  // Weights differ in unit per edge type (counts, % share, co-mentions): scale each type to 0–1.
  const scaled = (list: SnaEdge[]) => {
    const max = Math.max(1e-9, ...list.map((e) => e.weight));
    return list.map((e) => ({ ...e, weight: e.weight / max }));
  };
  const edges = [
    ...scaled(issueEdges),
    ...scaled(kt.map((e) => ({ source: e.source, target: `topik:${e.target}`, weight: e.weight }))),
    ...scaled(kk.map((e) => ({ source: e.source, target: e.target, weight: e.weight }))),
  ];
  const issueWeight = new Map<string, { label: string; w: number }>();
  for (const a of shown) for (const i of a.issues) issueWeight.set(i.key, { label: i.label, w: (issueWeight.get(i.key)?.w ?? 0) + i.statements + i.articles });
  const maxActor = Math.max(1, ...shown.map((a) => a.mentions));
  const maxIssue = Math.max(1, ...[...issueWeight.values()].map((v) => v.w));
  const topicWeight = new Map<string, number>();
  for (const e of kt) topicWeight.set(e.target, (topicWeight.get(e.target) ?? 0) + e.weight);
  const maxTopic = Math.max(1e-9, ...topicWeight.values());
  const nodes: SnaNode[] = [
    ...shown.map((a): SnaNode => ({ id: a.key, label: a.name, kind: "actor", stance: a.stance, size: a.mentions })),
    ...[...topicWeight].map(([label, w]): SnaNode => ({ id: `topik:${label}`, label, kind: "topic", size: (maxActor * 0.3 * w) / maxTopic })),
    // Issues share the actors' radius scale: the heaviest issue is drawn like a mid-size actor.
    ...[...issueWeight].map(([key, v]): SnaNode => ({ id: `issue:${key}`, label: v.label, kind: "issue", size: (maxActor * 0.5 * v.w) / maxIssue })),
  ];
  return { nodes, edges, shown };
}

/** "Peta jaringan sosial (SNA)": actors (PRO / NETRAL / KONTRA columns) linked to the issues they speak on or appear with. */
export function SnaMap({
  actors,
  current,
  sp,
  canProfile,
  kl,
}: {
  actors: ActorEntry[];
  current: string | null;
  sp: QueryState;
  canProfile: boolean;
  /** Curated K/L network (kl_topic_edges) of the latest edition on or before the page's last day. */
  kl: { date: string; edges: KlEdge[] } | null;
}) {
  if (actors.length === 0) return <EmptyState description="Tidak ada aktor sesuai filter." />;
  const { nodes, edges, shown } = snaGraph(actors, current, kl?.edges);
  const h = Math.max(420, Math.min(640, 260 + shown.length * 9));
  const placed = layoutSna(nodes, edges, SNA_W, h);
  const at = new Map(placed.map((n) => [n.id, n]));
  const maxW = Math.max(1, ...edges.map((e) => e.weight));
  const touches = (e: SnaEdge) => e.source === current || e.target === current;
  const ego = current ? new Set([current, ...edges.filter(touches).flatMap((e) => [e.source, e.target])]) : null;
  const curated = (e: SnaEdge) => !e.target.startsWith("issue:");
  const hrefOf = (id: string) => {
    if (id.startsWith("issue:")) return `${hrefWith("/isu", sp, { isu: id.slice(6) })}#sna`;
    if (id.startsWith("topik:")) return null;
    const a = shown.find((x) => x.key === id);
    if (!a) return null;
    return canProfile ? profileHref(sp, a.name) : a.slug ? `/kl/${a.slug}` : null;
  };
  const counts = Object.fromEntries(STANCES.map((s) => [s, shown.filter((a) => a.stance === s).length])) as Record<Stance, number>;

  return (
    <figure className="space-y-3">
      <SectionLegend
        items={[
          { label: "PRO", color: STANCE_MARK.pro },
          { label: "NETRAL", color: STANCE_MARK.netral },
          { label: "KONTRA", color: STANCE_MARK.kontra },
          { label: "Isu", color: ISSUE_MARK },
          ...(kl ? [{ label: `Topik K/L kurasi ${fmtDate(kl.date, "d MMM")}`, color: ISSUE_MARK, shape: "tick" as const }] : []),
        ]}
      />
      <p className="text-xs text-fg-subtle xl:hidden">Geser untuk melihat seluruh peta; teks tetap 12 px.</p>
      <div className="-mx-1 overflow-x-auto px-1">
        <svg
          viewBox={`0 0 ${SNA_W} ${h}`}
          className="block h-auto w-full min-w-[1000px] rounded-[var(--radius-md)] bg-sunken/50"
          role="group"
          aria-label={`Peta jaringan: ${fmtNumber(shown.length)} aktor (${counts.kontra} KONTRA, ${counts.netral} NETRAL, ${counts.pro} PRO) dan ${fmtNumber(placed.length - shown.length)} isu, ${fmtNumber(edges.length)} relasi`}
        >
          {STANCES.map((s) => (
            <text key={s} x={SNA_W * { kontra: 0.2, netral: 0.5, pro: 0.8 }[s]} y={20} textAnchor="middle" className="fill-fg-subtle font-display text-[12px] font-extrabold tracking-[0.12em]">
              {STANCE_SHORT_UP[s]} · {counts[s]}
            </text>
          ))}
          <g aria-hidden>
            {edges.map((e) => {
              const s = at.get(e.source);
              const t = at.get(e.target);
              if (!s || !t) return null;
              const on = ego === null || touches(e);
              return (
                <line
                  key={`${e.source}>${e.target}`}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={t.kind === "actor" ? "var(--neutral-mark)" : STANCE_MARK[s.stance ?? "netral"]}
                  strokeOpacity={ego === null ? 0.32 : on ? 0.85 : 0.08}
                  strokeWidth={1 + 2.5 * Math.sqrt(e.weight / maxW)}
                  strokeDasharray={curated(e) ? "5 3" : undefined}
                />
              );
            })}
          </g>
          {placed.map((n) => {
            const href = hrefOf(n.id);
            const dim = ego !== null && !ego.has(n.id);
            const fill = n.kind === "actor" ? STANCE_MARK[n.stance ?? "netral"] : ISSUE_MARK;
            const actor = n.kind === "actor" ? shown.find((a) => a.key === n.id) : null;
            const title = actor ? `${actor.name} · ${STANCE_SHORT_UP[actor.stance]} · ${fmtNumber(actor.mentions)} sebutan · ${fmtNumber(actor.issues.length)} isu` : n.kind === "topic" ? `Topik ${n.label} · jaringan K/L kurasi` : `Isu ${n.label}`;
            const body = (
              <>
                <title>{title}</title>
                <circle cx={n.x} cy={n.y} r={n.r + 5} fill="none" stroke="var(--ring)" strokeWidth={2} className="opacity-0 transition-opacity group-focus-visible:opacity-100" />
                {n.id === current && <circle cx={n.x} cy={n.y} r={n.r + 6} fill="none" stroke="var(--gold)" strokeWidth={2.5} />}
                {n.kind !== "actor" ? (
                  <rect
                    x={n.x - n.r}
                    y={n.y - n.r}
                    width={2 * n.r}
                    height={2 * n.r}
                    rx={4}
                    fill={n.kind === "topic" ? "var(--surface)" : fill}
                    stroke={n.kind === "topic" ? fill : undefined}
                    strokeWidth={2}
                  />
                ) : (
                  <circle cx={n.x} cy={n.y} r={n.r} fill={fill} fillOpacity={actor?.risk?.band === "tinggi" ? 1 : 0.75} stroke="var(--surface)" strokeWidth={1.5} />
                )}
              </>
            );
            return href ? (
              <a key={n.id} href={href} className="group cursor-pointer outline-none" style={{ opacity: dim ? 0.3 : 1 }} aria-label={title}>
                {body}
              </a>
            ) : (
              <g key={n.id} opacity={dim ? 0.3 : 1}>
                {body}
              </g>
            );
          })}
          {/* Labels last, so no node paints over a name. */}
          <g aria-hidden className="pointer-events-none">
            {placed.map(
              (n) =>
                n.labelAt && (
                  <text
                    key={n.id}
                    x={n.labelAt.x}
                    y={n.labelAt.y}
                    textAnchor={n.labelAt.anchor}
                    opacity={ego !== null && !ego.has(n.id) ? 0.3 : 1}
                    className="fill-fg font-display text-[12px] font-bold"
                    style={{ paintOrder: "stroke", stroke: "var(--sunken)", strokeWidth: 3 }}
                  >
                    {n.labelAt.text}
                  </text>
                ),
            )}
          </g>
        </svg>
      </div>
      <figcaption className="meta">
        Ukuran = sebutan berita · garis = pernyataan atau berita bersama isu
        {kl && ` · garis putus = jaringan K/L kurasi ${fmtDate(kl.date)} (topik dan K/L yang disebut bersama)`} · cincin emas = aktor yang sedang dibuka ·{" "}
        {canProfile ? "klik aktor = profil" : "klik pejabat = halaman K/L"}, klik isu = filter
        {actors.length > shown.length && ` · ${fmtNumber(shown.length)} dari ${fmtNumber(actors.length)} aktor (teratas per klasifikasi menurut sebutan + pernyataan)`}
      </figcaption>
    </figure>
  );
}
