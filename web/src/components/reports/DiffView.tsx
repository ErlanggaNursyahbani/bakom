import { Chip, SectionLegend } from "@/components/ui";
import { fmtNumber } from "@/lib/format";
import { diffStats, type DiffSegment, type SectionDiff } from "@/lib/reports/diff";

const STATUS = {
  added: { tone: "positive", label: "Bagian baru" },
  removed: { tone: "negative", label: "Bagian dihapus" },
  changed: { tone: "gold", label: "Diubah" },
} as const;

function Segments({ segs }: { segs: DiffSegment[] }) {
  return (
    <>
      {segs.map((s, i) =>
        s.op === "add" ? (
          <ins key={i} className="rounded-sm bg-positive-soft text-positive-fg no-underline">
            {s.text}
          </ins>
        ) : s.op === "del" ? (
          <del key={i} className="mr-0.5 rounded-sm bg-negative-soft text-negative-fg">
            {s.text}
          </del>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

/** Word-level diff of two versions; unchanged sections are folded away. */
export function DiffView({ diffs }: { diffs: SectionDiff[] }) {
  const changed = diffs.filter((d) => d.status !== "same");
  const { added, removed } = diffStats(changed);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">
          <span className="num font-bold text-fg">{fmtNumber(changed.length)}</span> bagian berubah ·{" "}
          <span className="num font-bold text-positive-fg">+{fmtNumber(added)}</span> /{" "}
          <span className="num font-bold text-negative-fg">−{fmtNumber(removed)}</span> kata
        </p>
        <SectionLegend
          items={[
            { label: "Ditambahkan", color: "var(--positive)" },
            { label: "Dihapus", color: "var(--negative)" },
          ]}
        />
      </div>
      {changed.length === 0 && <p className="text-sm text-fg-muted">Tidak ada perbedaan isi antara kedua versi.</p>}
      {changed.map((d) => {
        const st = STATUS[d.status as keyof typeof STATUS];
        return (
          <section key={d.key} className="flex flex-col gap-2 border-t border-line pt-4 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-fg">
                <Segments segs={d.heading} />
              </h3>
              <Chip tone={st.tone}>{st.label}</Chip>
            </div>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-fg-muted">
              <Segments segs={d.body} />
            </p>
          </section>
        );
      })}
    </div>
  );
}
