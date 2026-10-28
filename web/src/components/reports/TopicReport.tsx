import { CircleHelp, Search } from "lucide-react";
import { SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createTopicDraftAction } from "@/lib/reports/actions";
import { TOPIC_MAX, TOPIC_MIN } from "@/lib/reports/topic";
import { SubmitButton } from "./SubmitButton";

const EXAMPLES = ["flash report demo 20 oktober", "sentimen karhutla 19 okt", "analisis aktor IHSG", "rekomendasi MBG hari ini"];

/**
 * "Report Topik Custom": one text request ("sentimen karhutla 19 okt") → a draft from our data. The rules read the
 * type, a tracked issue and a date; other words are searched in the stored articles. Nothing found → `clarify`
 * shows the request again with the edition's issues as one-click choices.
 */
export function TopicReport({
  date,
  initial,
  clarify,
  issues,
  action = createTopicDraftAction,
}: {
  date: string;
  initial: string;
  clarify: boolean;
  issues: { key: string; name: string }[];
  /** Form action; the OLR build posts to its JSON route instead of the server action. */
  action?: (form: FormData) => void | Promise<void>;
}) {
  return (
    <SectionPanel
      title="Report Topik Custom"
      description="Tulis jenis, topik dan tanggal. Isu yang terpantau memakai Viral Meter dan arahan; topik lain dicari di berita 7 hari terakhir."
    >
      <div id="topik" className="scroll-mt-28">
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="d" value={date} />
          <div className="min-w-0 flex-[1_1_16rem]">
            <label htmlFor="topik-q" className="mb-1 block text-xs font-semibold text-fg-muted">
              Permintaan laporan
            </label>
            <input
              id="topik-q"
              name="topik"
              type="text"
              required
              minLength={TOPIC_MIN}
              maxLength={TOPIC_MAX}
              defaultValue={initial}
              placeholder="mis. sentimen karhutla 19 okt"
              autoComplete="off"
              aria-describedby={clarify ? "topik-klarifikasi" : undefined}
              className={cn(
                "h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-base text-fg placeholder:text-fg-subtle hover:border-accent-line focus-visible:border-accent",
                clarify && "border-gold",
              )}
            />
          </div>
          <SubmitButton icon={<Search aria-hidden className="size-4" />}>Susun draf</SubmitButton>
        </form>

        {clarify ? (
          <div id="topik-klarifikasi" role="status" className="mt-4 rounded-[var(--radius-md)] bg-gold-soft px-3.5 py-3">
            <p className="flex items-start gap-2 text-sm font-semibold text-gold-fg">
              <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                Topik “{initial}” belum ada di data COMINT: bukan isu terpantau dan tidak muncul di berita 7 hari terakhir. Pilih
                isu edisi ini, atau ubah kata kuncinya.
              </span>
            </p>
            {issues.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {issues.slice(0, 6).map((i) => (
                  <li key={i.key}>
                    <form action={action}>
                      <input type="hidden" name="d" value={date} />
                      <input type="hidden" name="topik" value={`analisis ${i.name}`} />
                      <button
                        type="submit"
                        className="h-9 rounded-full border border-line-strong bg-surface px-3.5 font-display text-sm font-extrabold text-fg hover:border-accent-line hover:bg-accent-soft"
                      >
                        {i.name}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-fg-subtle">
            Contoh: {EXAMPLES.map((e, i) => (
              <span key={e}>
                {i > 0 && " · "}
                <span className="text-fg-muted">{e}</span>
              </span>
            ))}
          </p>
        )}
      </div>
    </SectionPanel>
  );
}
