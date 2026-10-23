import Link from "next/link";
import { AlignmentChip, Avatar, Chip, SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { MISALIGNED_ACTION, MISALIGNED_ACTION_SHORT, misalignedSeverity, speakerOf, statementClusterLabel, type StatementRow } from "./model";
import { StatementFlags } from "./RegisterPanel";

const LIMIT = 6;

/**
 * "Pernyataan tidak selaras dengan pusat": the register filtered to perlu diselaraskan + menekan (rows come
 * already ordered by misalignedFirst). Each card opens the statement drawer in the register; the footer jumps to
 * the full filtered register. Menekan cards carry a red tint (never a side rail).
 */
export function MisalignedPanel({
  rows,
  itemHref,
  registerHref,
  className,
}: {
  rows: StatementRow[];
  itemHref: (s: StatementRow) => string;
  registerHref: { menekan: string; perlu: string };
  className?: string;
}) {
  const shown = rows.slice(0, LIMIT);
  const menekan = rows.filter((s) => s.alignment === "menekan").length;
  return (
    <SectionPanel
      title="Pernyataan tidak selaras dengan pusat"
      description="Perlu diselaraskan dan menekan; yang menekan dan memicu respons negatif lebih dulu, dengan aksi BAKOM per tingkat."
      meta={`${fmtNumber(rows.length)} pernyataan`}
      className={className}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Semua pernyataan terpetakan sejalan atau netral.</p>
      ) : (
        <>
          <ol className="grid gap-3 xl:grid-cols-2">
            {shown.map((s) => (
              <li key={s.id} className="min-w-0">
                <Link
                  href={itemHref(s)}
                  scroll={false}
                  className={cn(
                    "flex h-full flex-col gap-2.5 rounded-[var(--radius-md)] border p-3.5 transition-[border-color,box-shadow] duration-[var(--dur-fast)] hover:border-accent-line hover:shadow-[var(--glow)]",
                    s.alignment === "menekan"
                      ? "border-negative/35 bg-[linear-gradient(160deg,var(--negative-soft),transparent_75%)]"
                      : "border-line bg-sunken",
                  )}
                >
                  <span className="flex items-start gap-2.5">
                    <Avatar name={speakerOf(s)} images={s} institution={!s.officialSlug} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display font-extrabold text-fg">{speakerOf(s)}</span>
                      <span className="block truncate text-sm text-fg-subtle">
                        {[s.speakerPosition, s.institutionAbbr].filter(Boolean).join(" · ") || statementClusterLabel(s.cluster)}
                      </span>
                    </span>
                    {s.date && <span className="num shrink-0 text-xs text-fg-subtle">{fmtDate(s.date, "d MMM")}</span>}
                  </span>
                  <span className="line-clamp-3 text-sm leading-relaxed text-fg">{s.summary}</span>
                  <span className="mt-auto flex flex-wrap items-center gap-1.5">
                    <AlignmentChip alignment={s.alignment} />
                    <StatementFlags s={s} />
                  </span>
                  <Action s={s} />
                </Link>
              </li>
            ))}
          </ol>
          <dl className="mt-4 grid gap-1.5 rounded-[var(--radius-md)] bg-sunken px-3.5 py-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
            <dt className="font-semibold text-negative-fg">Tinggi · menekan atau pemicu</dt>
            <dd className="text-fg-muted">{MISALIGNED_ACTION.tinggi}</dd>
            <dt className="font-semibold text-gold-fg">Sedang · perlu diselaraskan</dt>
            <dd className="text-fg-muted">{MISALIGNED_ACTION.sedang}</dd>
          </dl>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
            {rows.length > shown.length && (
              <span>
                <span className="num">{fmtNumber(shown.length)}</span> dari <span className="num">{fmtNumber(rows.length)}</span>{" "}
                ditampilkan.
              </span>
            )}
            <span>Buka di register:</span>
            {menekan > 0 && (
              <Link
                href={registerHref.menekan}
                className="font-semibold whitespace-nowrap text-fg underline decoration-line-strong underline-offset-4 hover:decoration-accent"
              >
                Menekan (<span className="num">{fmtNumber(menekan)}</span>)
              </Link>
            )}
            {rows.length > menekan && (
              <Link
                href={registerHref.perlu}
                className="font-semibold whitespace-nowrap text-fg underline decoration-line-strong underline-offset-4 hover:decoration-accent"
              >
                Perlu diselaraskan (<span className="num">{fmtNumber(rows.length - menekan)}</span>)
              </Link>
            )}
          </p>
        </>
      )}
    </SectionPanel>
  );
}

/** Follow-up for the statement's severity (menekan or pemicu = tinggi, perlu diselaraskan = sedang); full text in the footer. */
function Action({ s }: { s: StatementRow }) {
  const sev = misalignedSeverity(s);
  if (!sev) return null;
  return (
    <span className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-sm text-fg-muted">
      <Chip tone={sev === "tinggi" ? "negative" : "gold"}>{sev === "tinggi" ? "Tinggi" : "Sedang"}</Chip>
      <span>
        <span className="font-semibold text-fg">Aksi:</span> {MISALIGNED_ACTION_SHORT[sev]}
      </span>
    </span>
  );
}
