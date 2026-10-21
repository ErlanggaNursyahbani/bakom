import { ButtonLink, EmptyState } from "@/components/ui";
import { fmtDate } from "@/lib/format";

/**
 * Empty edition: says what is missing and why, and links to the latest edition that has data
 * (when that is a different edition). Used by Tokoh, Media and Program.
 */
export function EditionEmpty({ what, date, latest, path }: { what: string; date: string | null; latest: string | null; path: string }) {
  const other = latest && latest !== date ? latest : null;
  return (
    <EmptyState
      description={`${what} belum ada untuk edisi ${date ? fmtDate(date) : "ini"}. Data masuk setiap pagi; pilih edisi lain di bilah atas.`}
      action={
        other ? (
          <ButtonLink href={`${path}?d=${other}`} variant="secondary" size="sm">
            Buka edisi {fmtDate(other)}
          </ButtonLink>
        ) : undefined
      }
    />
  );
}
