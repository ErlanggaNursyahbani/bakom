import { Card, SectionLegend } from "@/components/ui";
import { fmtNumber, fmtSigned } from "@/lib/format";
import { mediaScopeName, type OutletRow } from "./model";
import { QuadrantScatter } from "./QuadrantScatter";

/** Score Narasi bands, same as the takeaway's tone words (±5 = berimbang). */
const toneColor = (score: number) => (score > 5 ? "var(--positive)" : score < -5 ? "var(--negative)" : "var(--neutral-mark)");

/**
 * Media mapping (old COMINT "Pemetaan media"): each curated outlet by Score Narasi (x) and volume rank (y, rank 1
 * on top). Outlets without a score or a rank are listed under the map instead of being placed.
 */
export function OutletMap({ outlets, scope }: { outlets: OutletRow[]; scope: string }) {
  const placed = outlets.filter(
    (o): o is OutletRow & { score: number; volumeRank: number } => o.score !== null && o.volumeRank !== null,
  );
  if (placed.length < 2) return null;
  const left = outlets.filter((o) => o.score === null || o.volumeRank === null);
  const maxRank = Math.max(...placed.map((o) => o.volumeRank));
  // Symmetric around 0 (berimbang stays centred), fitted to the data in steps of 25 so the points spread out.
  const reach = Math.min(100, Math.ceil((Math.max(...placed.map((o) => Math.abs(o.score))) + 5) / 25) * 25);
  return (
    <Card
      title="Pemetaan media · nada × volume"
      description={`Score Narasi tiap media terhadap peringkat volumenya, ${mediaScopeName(scope)}`}
      meta={`Analisis kurasi · sumbu Score Narasi −${reach} s.d. +${reach}`}
      className="min-w-0"
    >
      <SectionLegend
        className="mb-4"
        items={[
          { label: "Positif (> +5)", color: "var(--positive)" },
          { label: "Berimbang", color: "var(--neutral-mark)" },
          { label: "Negatif (< −5)", color: "var(--negative)" },
        ]}
      />
      <QuadrantScatter
        label="Media menurut Score Narasi dan peringkat volume"
        points={placed.map((o) => ({
          key: o.outlet,
          label: o.outlet,
          x: o.score,
          y: o.volumeRank,
          color: toneColor(o.score),
          value: `Score ${fmtSigned(o.score, { digits: 0 })} · peringkat volume ${fmtNumber(o.volumeRank)}`,
        }))}
        x={{
          min: -100,
          max: 100,
          split: 0,
          label: "← Nada negatif · Score Narasi · nada positif →",
        }}
        y={{
          min: 0.5,
          max: maxRank + 0.5,
          split: Math.ceil(maxRank / 2) + 0.5,
          label: "Peringkat volume",
          invert: true,
        }}
        quadrants={["Ramai · negatif", "Ramai · positif", "Sepi · negatif", "Sepi · positif"]}
      />
      {left.length > 0 && (
        <p className="mt-3 text-xs text-fg-subtle">
          Tidak dipetakan (tanpa skor atau peringkat volume): {left.map((o) => o.outlet).join(", ")}.
        </p>
      )}
    </Card>
  );
}
