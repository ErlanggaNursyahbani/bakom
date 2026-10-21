import { cn } from "@/lib/cn";

/** Loading placeholder with a transform-only shimmer. Size it with className (h-*, w-*). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("shimmer rounded-[var(--radius-sm)]", className)} />;
}

/** Standard page skeleton for loading.tsx files: mirrors masthead → KPI band → chart → table. */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Memuat">
      <div className="mb-8 space-y-3 border-b border-line pb-6 md:mb-10 md:pb-8">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-8 w-full max-w-2xl" />
        <Skeleton className="h-8 w-2/3 max-w-xl" />
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-line bg-line lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-3 bg-surface p-4 md:p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-[var(--radius-md)] lg:col-span-2" />
        <Skeleton className="h-72 rounded-[var(--radius-md)]" />
      </div>
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
