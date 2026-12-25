import { Skeleton } from "./skeleton";

type ReportLoadingSkeletonProps = {
  label: string;
  rows?: number;
  columns?: number;
  summaryCards?: number;
};

export function ReportLoadingSkeleton({
  label,
  rows = 6,
  columns = 5,
  summaryCards = 0,
}: ReportLoadingSkeletonProps) {
  const gridTemplateColumns = `minmax(12rem, 2fr) repeat(${Math.max(columns - 1, 0)}, minmax(5rem, 1fr))`;

  return (
    <section role="status" aria-label={`Loading ${label}`} aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading {label}…</span>
      {summaryCards > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: summaryCards }, (_, index) => (
            <div key={index} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-32 max-w-full" />
            </div>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="grid gap-4 border-b border-border bg-muted/30 px-4 py-3" style={{ gridTemplateColumns }}>
          {Array.from({ length: columns }, (_, index) => (
            <Skeleton key={index} className="h-3 w-4/5" />
          ))}
        </div>
        <div className="divide-y divide-border/60 px-4">
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className="grid items-center gap-4 py-4" style={{ gridTemplateColumns }}>
              {Array.from({ length: columns }, (_, column) => (
                <Skeleton
                  key={column}
                  className={`h-4 ${column === 0 ? "w-4/5" : row % 2 === 0 ? "w-3/5" : "w-2/5"} ${column > 0 ? "ml-auto" : ""}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
