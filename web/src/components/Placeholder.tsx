import { Construction } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

/** Temporary page body until the owning feature agent builds the route. */
export function Placeholder({ title, question, owner }: { title: string; question: string; owner: string }) {
  return (
    <>
      <PageHeader eyebrow={question} title={title} />
      <EmptyState
        icon={<Construction aria-hidden className="size-6" />}
        title="Halaman sedang dibangun"
        description={`Rute ini dikerjakan oleh agen '${owner}'.`}
      />
    </>
  );
}
