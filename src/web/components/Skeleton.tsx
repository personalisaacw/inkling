/** Shimmer block (DESIGN.md Components: Skeleton). Size it with `className`. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`.trim()} />;
}

export function HomeSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div className="flex items-center justify-between gap-6 mb-6">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-11 w-28" />
      </div>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-14 items-start">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-48 max-w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="grid gap-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    </div>
  );
}

export function PostsSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div className="flex items-center justify-between gap-6 mb-4">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-11 w-28" />
      </div>
      <div className="grid gap-3">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-5 min-h-14 border-b border-line">
            <Skeleton className="h-12 w-12 shrink-0" />
            <Skeleton className="h-4 flex-1 min-w-0" />
            <Skeleton className="hidden sm:block h-4 w-20" />
            <Skeleton className="hidden sm:block h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PostSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div className="flex items-center gap-4 mt-2">
        <Skeleton className="h-16 w-16 shrink-0" />
        <div className="flex-1 min-w-0 grid gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-64 w-full mt-8" />
    </div>
  );
}
