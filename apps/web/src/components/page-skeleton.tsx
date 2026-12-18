export function ModuleSkeleton({ className = 'h-24' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[16px] border border-border bg-surface ${className}`}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 px-5 py-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-9 animate-pulse rounded-[10px] bg-muted" />
      ))}
    </div>
  );
}

export function CardSkeleton({ className = 'h-40' }: { className?: string }) {
  return <ModuleSkeleton className={className} />;
}

export function MetricsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <ModuleSkeleton key={index} className="h-[92px]" />
      ))}
    </div>
  );
}
