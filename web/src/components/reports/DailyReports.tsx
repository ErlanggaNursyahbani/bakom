import { Download } from "lucide-react";
import { Chip, EmptyState, SectionPanel, buttonClass, type ChipTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateLong, fmtDateTime } from "@/lib/format";
import {
  DAILY_KINDS,
  DAILY_LABEL,
  dailyHref,
  fmtSize,
  type DailyDay,
  type DailyItem,
  type DailyStatus,
} from "@/lib/reports/daily";
import { DailyReview } from "./DailyReview";

const STATUS: Record<DailyStatus, { tone: ChipTone; label: string }> = {
  draft: { tone: "neutral", label: "Draf" },
  published: { tone: "positive", label: "Terbit" },
  rejected: { tone: "negative", label: "Ditolak" },
};

function StatusChip({ status }: { status: DailyStatus }) {
  return (
    <Chip tone={STATUS[status].tone} dot>
      {STATUS[status].label}
    </Chip>
  );
}

function meta(r: DailyItem): string {
  const when = r.publishedAt ? `Terbit ${fmtDateTime(r.publishedAt)}` : `Dibuat ${fmtDateTime(r.createdAt)}`;
  return `PDF · ${fmtSize(r.sizeBytes)} · ${when}${r.status === "published" ? "" : ` · narasi ${r.narrativeSource === "llm" ? "LLM" : "templat"}`}`;
}

interface Roles {
  reviewer: boolean;
  withdrawer: boolean;
  viewer: boolean;
}

/** The date chosen in the header: one row per report with a large download button (Terbitkan/Tolak a draft,
 * Tarik a published one). */
function SelectedDay({ day, reviewer, withdrawer, viewer }: { day: DailyDay } & Roles) {
  return (
    <ul className="divide-y divide-line">
      {DAILY_KINDS.map((kind) => {
        const r = day.reports[kind];
        const name = `${DAILY_LABEL[kind]} ${fmtDate(day.date)}`;
        return (
          <li key={kind} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:gap-6">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h4 className="font-display text-base font-black text-fg">{DAILY_LABEL[kind]}</h4>
                {r && <StatusChip status={r.status} />}
              </div>
              {r ? (
                <p className="meta mt-1">{meta(r)}</p>
              ) : (
                <p className="mt-1 text-sm text-fg-subtle">
                  {viewer ? "Belum terbit untuk tanggal ini." : "Belum dibuat untuk tanggal ini."}
                </p>
              )}
            </div>
            {r && (
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                {reviewer && r.status === "draft" && <DailyReview id={r.id} name={name} actions={["publish", "reject"]} />}
                {withdrawer && r.status === "published" && <DailyReview id={r.id} name={name} actions={["withdraw"]} />}
                <a
                  href={dailyHref(kind, day.date)}
                  download={r.filename}
                  aria-label={`Unduh ${name} (PDF, ${fmtSize(r.sizeBytes)})`}
                  className={buttonClass(r.status === "published" ? "primary" : "secondary", "md", "h-11 w-full px-5 sm:w-auto")}
                >
                  <Download aria-hidden />
                  Unduh PDF
                </a>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Earlier dates: one line each, a small download link per report that exists. */
function EarlierDays({ days }: { days: DailyDay[] }) {
  return (
    <ul className="divide-y divide-line">
      {days.map((day) => (
        <li key={day.date} className="flex flex-col gap-2 py-3 last:pb-0 md:flex-row md:items-center md:gap-6">
          <p className="num w-32 shrink-0 text-sm font-bold text-fg">{fmtDate(day.date)}</p>
          <div className="flex flex-wrap gap-x-2 gap-y-1">
            {DAILY_KINDS.map((kind) => {
              const r = day.reports[kind];
              if (!r) return null;
              return (
                <a
                  key={kind}
                  href={dailyHref(kind, day.date)}
                  download={r.filename}
                  aria-label={`Unduh ${DAILY_LABEL[kind]} ${fmtDate(day.date)} (PDF, ${fmtSize(r.sizeBytes)}, ${STATUS[r.status].label})`}
                  className={cn(buttonClass("ghost", "sm"), "-ml-1 text-fg")}
                >
                  <Download aria-hidden className="text-accent-fg" />
                  {DAILY_LABEL[kind]}
                  {r.status !== "published" && <StatusChip status={r.status} />}
                </a>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Laporan harian" on /laporan: the pipeline's daily PDFs (Daily Brief, Media Summary, MBG/BGN) for the date
 * chosen in the header (`date`, null without editions), then the other recent dates.
 */
export function DailyReports({ days, date, ...roles }: { days: DailyDay[]; date: string | null } & Roles) {
  const { viewer } = roles;
  const selected = date ? (days.find((d) => d.date === date) ?? { date, reports: {} }) : null;
  const earlier = days.filter((d) => d.date !== date);
  return (
    <div id="laporan-harian" className="mb-6 scroll-mt-24 md:mb-8">
      <SectionPanel
        title="Laporan harian"
        description={
          viewer
            ? "PDF yang sudah diterbitkan, siap diunduh dan dibagikan."
            : "Dibuat dan diterbitkan otomatis setiap pagi pukul 07.10 WIB dari edisi yang ditutup 07.00. Tarik laporan yang keliru; Viewer hanya melihat yang terbit."
        }
      >
        {!selected ? (
          <EmptyState
            description={
              viewer ? "Belum ada laporan harian yang terbit." : "Belum ada edisi. Laporan pertama dibuat pukul 07.10 WIB."
            }
          />
        ) : (
          <div className="space-y-6">
            <section aria-labelledby="laporan-harian-terbaru">
              <h3 id="laporan-harian-terbaru" className="mb-3 font-display text-md font-black text-fg">
                {fmtDateLong(selected.date)}
              </h3>
              <SelectedDay day={selected} {...roles} />
            </section>
            {earlier.length > 0 && (
              <section aria-labelledby="laporan-harian-sebelumnya" className="border-t border-line pt-4">
                <h3 id="laporan-harian-sebelumnya" className="label-caps mb-1">
                  Tanggal lain
                </h3>
                <EarlierDays days={earlier} />
              </section>
            )}
          </div>
        )}
      </SectionPanel>
    </div>
  );
}
