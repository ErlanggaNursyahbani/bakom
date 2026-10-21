import { PageHeader, Reveal, SectionLegend } from "@/components/ui";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { ProgramCard } from "@/components/programs/ProgramCard";
import { programsTakeaway, rankPrograms } from "@/components/programs/model";
import { withParams } from "@/components/people/url";
import { requireUser } from "@/lib/auth";
import { resolveEditionDate } from "@/lib/edition";
import { fmtDate } from "@/lib/format";
import type { SearchParams } from "@/lib/page";
import { latestProgramEdition, listPrograms } from "@/lib/queries/programs";
import { getViralConfig } from "@/lib/settings";

const QUESTION = "Bagaimana persepsi program prioritas?";

export default async function ProgramPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const sp = await searchParams;
  const date = await resolveEditionDate(sp.d);
  const [programs, cfg] = await Promise.all([date ? listPrograms(date) : Promise.resolve([]), getViralConfig()]);
  if (!date || programs.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={await latestProgramEdition()} path="/program" />
      </>
    );
  }

  const ranked = rankPrograms(programs);
  const urgent = ranked.filter((p) => p.level === "siaga" || p.level === "krisis");
  const others = ranked.filter((p) => !urgent.includes(p));
  const href = (key: string) => withParams(`/program/${encodeURIComponent(key)}`, { d: date });

  return (
    <>
      <PageHeader eyebrow={QUESTION} meta={`Edisi ${fmtDate(date)} · ${programs.length} program`} title={programsTakeaway(programs)} />

      <SectionLegend
        className="mb-6"
        items={[
          { label: "Pro (media sosial)", color: "var(--positive)" },
          { label: "Kontra (media sosial)", color: "var(--negative)" },
        ]}
      />

      {urgent.length > 0 && (
        <section aria-labelledby="pg-urgent" className="mb-10">
          <h2 id="pg-urgent" className="mb-3 text-md font-bold text-fg">
            Perlu perhatian
          </h2>
          <Reveal as="ul" className="grid gap-4 md:grid-cols-2">
            {urgent.map((p) => (
              <li key={p.key}>
                <ProgramCard p={p} href={href(p.key)} cfg={cfg} featured />
              </li>
            ))}
          </Reveal>
        </section>
      )}

      {others.length > 0 && (
        <section aria-labelledby="pg-others">
          <h2 id="pg-others" className="mb-3 text-md font-bold text-fg">
            {urgent.length ? "Program lain yang dipantau" : "Program dipantau"}
          </h2>
          <Reveal as="ul" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((p) => (
              <li key={p.key}>
                <ProgramCard p={p} href={href(p.key)} cfg={cfg} />
              </li>
            ))}
          </Reveal>
        </section>
      )}
    </>
  );
}
