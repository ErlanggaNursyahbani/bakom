import Link from "next/link";
import { ExternalLink, Search } from "lucide-react";
import { AlignmentChip, BarList, Button, Card, Chip, EmptyState, SentimentChip, VmMeter, type Alignment } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import type { TopicResult } from "@/lib/queries/media-topic";
import type { ViralConfig } from "@/lib/viral";
import { MIN_LABELLED, platformLabel, safeUrl } from "./model";
import {
  netOf,
  TOPIC_ADVICE,
  TOPIC_MAX,
  TOPIC_RISK_LABEL,
  topicRisk,
  topicRuleText,
  type TopicQuery,
  type TopicRisk,
} from "./topic";

const RISK_TONE: Record<TopicRisk, "negative" | "gold" | "neutral"> = { tinggi: "negative", sedang: "gold", rendah: "neutral" };

/** Params kept when the form is submitted (the analysis replaces ?analisis= only). */
const KEPT = ["d", "r", "from", "to", "cakupan", "kronologi", "bukti"];

/**
 * Old COMINT "Analyze Topic": one GET form (?analisis=) plus the hottest headline keywords as one-click chips. The
 * result is computed on the server from pipeline articles, the statement register and social_posts counts, and
 * closes with "Rekomendasi otomatis" from the documented rule only.
 */
export function AnalyzeTopic({
  query,
  result,
  keywords,
  sp,
  windowLabel,
  date,
  cfg,
}: {
  query: TopicQuery | null;
  result: TopicResult | null;
  keywords: string[];
  sp: SearchRecord;
  windowLabel: string;
  date: string;
  cfg: ViralConfig;
}) {
  const q = query?.ok ? query.q : typeof sp.analisis === "string" ? sp.analisis : "";
  const error = query && !query.ok ? query.error : null;
  return (
    <div id="analisis" className="scroll-mt-24">
      <Card
        title="Analisis topik"
        description={`Ketik isu atau kata kunci; jejaknya dicari di berita pipeline ${windowLabel}, register pernyataan pejabat dan unggahan medsos`}
        className="min-w-0"
      >
        <form method="get" action="/media#analisis" role="search" aria-label="Analisis topik" className="flex flex-col gap-2 sm:flex-row">
          {KEPT.map((k) =>
            typeof sp[k] === "string" ? <input key={k} type="hidden" name={k} value={sp[k] as string} /> : null,
          )}
          <label htmlFor="analisis-q" className="sr-only">
            Isu atau kata kunci
          </label>
          <input
            id="analisis-q"
            name="analisis"
            defaultValue={q}
            maxLength={TOPIC_MAX}
            autoComplete="off"
            placeholder="mis. kabut asap, gaji ASN, sekolah rakyat"
            aria-invalid={error ? true : undefined}
            aria-describedby="analisis-hint"
            className={cn(
              "h-11 w-full min-w-0 rounded-[var(--radius-md)] border bg-surface px-3.5 text-base text-fg placeholder:text-fg-subtle sm:flex-1",
              "transition-colors duration-[var(--dur-fast)] hover:border-accent-line focus:border-accent-line",
              error ? "border-negative" : "border-line-strong",
            )}
          />
          <Button type="submit" icon={<Search aria-hidden className="size-4" />} className="h-11 shrink-0">
            Analisis
          </Button>
        </form>
        <p id="analisis-hint" aria-live="polite" className={cn("mt-2 text-sm", error ? "font-semibold text-negative-fg" : "text-fg-subtle")}>
          {error ?? "Setiap kata (3 huruf atau lebih) harus muncul sebagai awal kata di judul atau ringkasan."}
        </p>
        {keywords.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="label-caps mr-1">Kata kunci terhangat · 24 jam</span>
            {keywords.map((k) => (
              <Link
                key={k}
                href={`${withParams("/media", sp, { analisis: k })}#analisis`}
                aria-current={query?.ok && query.q.toLowerCase() === k ? "true" : undefined}
                className={cn(
                  "inline-flex min-h-10 items-center rounded-full border px-3 font-display text-sm font-bold sm:min-h-8",
                  "transition-colors duration-[var(--dur-fast)]",
                  query?.ok && query.q.toLowerCase() === k
                    ? "border-accent-line bg-accent-soft text-fg"
                    : "border-line text-fg-muted hover:border-accent-line hover:bg-accent-soft hover:text-fg",
                )}
              >
                {k}
              </Link>
            ))}
          </div>
        )}
        {query?.ok && result && <TopicResultView q={query.q} r={result} windowLabel={windowLabel} date={date} cfg={cfg} sp={sp} />}
      </Card>
    </div>
  );
}

function TopicResultView({
  q,
  r,
  windowLabel,
  date,
  cfg,
  sp,
}: {
  q: string;
  r: TopicResult;
  windowLabel: string;
  date: string;
  cfg: ViralConfig;
  sp: SearchRecord;
}) {
  const social = r.social.reduce((n, p) => n + p.posts, 0);
  const traces = r.articles + r.statementsTotal + social;
  if (traces === 0)
    return (
      <EmptyState
        className="mt-6"
        description={`Tidak ada jejak “${q}” di berita pipeline ${windowLabel}, register pernyataan, maupun unggahan medsos. Coba kata kunci lain atau salah satu kata kunci terhangat.`}
      />
    );
  const net = netOf(r.pos, r.neg, r.labelled);
  const enough = r.labelled >= MIN_LABELLED;
  // Issues come busiest first: the first one is the topic's main issue.
  const risk = topicRisk(net, r.labelled, r.issues[0]?.vm ?? null, cfg);
  const keep = Object.fromEntries(["d", "r", "from", "to"].filter((k) => typeof sp[k] === "string").map((k) => [k, sp[k]]));

  return (
    <div className="mt-6 space-y-6 border-t border-line pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="max-w-[60ch] font-display text-lg font-black text-balance text-fg">
          “{q}”: <span className="num">{fmtNumber(traces)}</span> jejak; <span className="num">{fmtNumber(r.articles)}</span> berita,{" "}
          <span className="num">{fmtNumber(r.statementsTotal)}</span> pernyataan pejabat,{" "}
          <span className="num">{fmtNumber(social)}</span> unggahan medsos.
        </h3>
        {risk && (
          <Chip tone={RISK_TONE[risk]} dot>
            Risiko {TOPIC_RISK_LABEL[risk]}
          </Chip>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Berita pipeline" value={fmtNumber(r.articles)} note={windowLabel} />
        <Stat
          label="Net sentimen berita"
          value={enough && net !== null ? fmtSigned(net, { digits: 0 }) : "—"}
          tone={enough && net !== null ? (net > 10 ? "text-positive-fg" : net < -10 ? "text-negative-fg" : "text-fg") : "text-fg-subtle"}
          note={
            enough
              ? `${fmtNumber(r.labelled)} artikel berlabel Jev`
              : `Sampel ${fmtNumber(r.labelled)} (<${MIN_LABELLED}), tidak disimpulkan`
          }
        />
        <Stat
          label="Pernyataan pejabat"
          value={r.registerDate ? fmtNumber(r.statementsTotal) : "—"}
          note={r.registerDate ? `register ${fmtDate(r.registerDate, "d MMM")}` : "Belum ada register"}
        />
        <Stat
          label="Unggahan medsos"
          value={r.socialInWindow ? fmtNumber(social) : "—"}
          note={
            r.socialInWindow
              ? r.social.map((p) => `${platformLabel(p.platform)} ${fmtNumber(p.posts)}`).join(" · ") || "tidak ada yang cocok"
              : "Belum ada unggahan di jendela ini"
          }
        />
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="analisis-isu">
            <h4 id="analisis-isu" className="label-caps mb-2">
              Isu terkait · Viral Meter
            </h4>
            {r.issues.length ? (
              <ul className="space-y-2">
                {r.issues.map((i) => (
                  <li key={i.key} className="grid grid-cols-[minmax(0,1fr)_minmax(7rem,10rem)] items-center gap-3 text-sm">
                    <span className="min-w-0">
                      <Link href={withParams(`/isu/${encodeURIComponent(i.key)}`, keep)} className="block truncate font-semibold text-fg hover:underline">
                        {i.label}
                      </Link>
                      <span className="num text-xs text-fg-subtle">
                        {fmtNumber(i.articles)} berita
                        {i.vmDate && i.vmDate !== date ? ` · VM per ${fmtDate(i.vmDate, "d MMM")}` : ""}
                      </span>
                    </span>
                    <VmMeter vm={i.vm} cfg={cfg} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fg-subtle">Berita yang cocok belum terhubung ke isu terpantau.</p>
            )}
          </section>
          <section aria-labelledby="analisis-media">
            <h4 id="analisis-media" className="label-caps mb-2">
              Media teratas
            </h4>
            {r.outlets.length ? (
              <BarList label="Media dengan berita terbanyak untuk topik ini" items={r.outlets.map((o) => ({ key: o.outlet, label: o.outlet, value: o.articles }))} />
            ) : (
              <p className="text-sm text-fg-subtle">Belum ada berita.</p>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section aria-labelledby="analisis-pernyataan">
            <h4 id="analisis-pernyataan" className="label-caps mb-2">
              Pernyataan pejabat{r.registerDate ? ` · register ${fmtDate(r.registerDate, "d MMM")}` : ""}
            </h4>
            {r.statements.length ? (
              <ul className="space-y-3">
                {r.statements.map((s) => (
                  <li key={s.id} className="text-sm">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-display font-extrabold text-fg">{s.speaker ?? s.institution ?? "Pejabat"}</span>
                      {s.speaker && s.institution && <span className="text-fg-subtle">{s.institution}</span>}
                      <AlignmentChip alignment={s.alignment as Alignment} />
                    </p>
                    <p className="mt-1 line-clamp-3 text-fg-muted">{s.summary}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fg-subtle">
                {r.registerDate ? "Tidak ada pernyataan yang cocok di register ini." : "Belum ada register pernyataan sampai tanggal ini."}
              </p>
            )}
            {r.statementsTotal > r.statements.length && (
              <p className="mt-2 text-xs text-fg-subtle">
                +<span className="num">{fmtNumber(r.statementsTotal - r.statements.length)}</span> pernyataan lain di{" "}
                <Link href={withParams("/kl", keep)} className="font-semibold text-accent-fg hover:underline">
                  K/L Watch
                </Link>
              </p>
            )}
          </section>
          <section aria-labelledby="analisis-terbaru">
            <h4 id="analisis-terbaru" className="label-caps mb-2">
              Berita terbaru
            </h4>
            {r.latest.length ? (
              <ul className="divide-y divide-line">
                {r.latest.map((a) => {
                  const href = safeUrl(a.url);
                  return (
                    <li key={a.id} className="py-2 first:pt-0">
                      <p className="text-sm leading-snug font-semibold text-fg">
                        {href ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline hover:underline-offset-4">
                            {a.title}
                            <ExternalLink aria-hidden className="ml-1 inline size-3.5 align-baseline text-fg-subtle" />
                            <span className="sr-only"> (tautan eksternal, tab baru)</span>
                          </a>
                        ) : (
                          a.title
                        )}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                        <span className="font-semibold text-fg-muted">{a.outlet ?? "Media tidak tercatat"}</span>
                        <time className="num" dateTime={a.publishedAt?.toISOString()}>
                          {fmtDate(a.publishedAt, "d MMM, HH.mm")}
                        </time>
                        {a.sentiment && <SentimentChip sentiment={a.sentiment} />}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-fg-subtle">Belum ada berita.</p>
            )}
          </section>
        </div>
      </div>

      <div className="rounded-[var(--radius-md)] border border-accent-line bg-accent-soft px-4 py-3">
        <p className="text-sm text-fg">
          <span className="font-display font-extrabold">Rekomendasi otomatis</span>
          {risk ? (
            <>
              {" "}
              · risiko {TOPIC_RISK_LABEL[risk].toLowerCase()}: {TOPIC_ADVICE[risk]}
            </>
          ) : (
            ` · belum ada sinyal: kurang dari ${MIN_LABELLED} artikel berlabel Jev dan isu utamanya belum punya Viral Meter.`
          )}
        </p>
        <p className="mt-1 text-xs text-fg-muted">{topicRuleText(cfg)}</p>
      </div>
      <p className="meta">
        Berita pipeline {windowLabel} · label Jev · register pernyataan · social_posts (hitungan saja) · analisis berbasis kata kunci, bukan
        pengganti kajian analis
      </p>
    </div>
  );
}

function Stat({ label, value, note, tone = "text-fg" }: { label: string; value: string; note: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-md)] bg-sunken px-3 py-2.5">
      <dt className="text-xs font-bold text-fg-muted">{label}</dt>
      <dd className={cn("num mt-0.5 text-xl font-bold", tone)}>{value}</dd>
      <dd className="text-xs text-fg-subtle">{note}</dd>
    </div>
  );
}
