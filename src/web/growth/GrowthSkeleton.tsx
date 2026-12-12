import { Skeleton } from '../components/Skeleton';

export const Title = () => <h1 className="m-0 mb-3 px-1 text-[1.25rem] font-[650] tracking-[-0.01em]">Growth</h1>;

export function GrowthSkeleton() {
  return (
    <div role="status" className="max-w-[40rem] mx-auto">
      <span className="sr-only">Loading</span>
      <Title />
      <div className="grid gap-4">
        <div className="px-1 grid gap-2">
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-5 w-40 rounded-pill" />
        </div>
        <Skeleton className="h-11 w-[260px] max-w-full justify-self-start" />
        <Skeleton className="h-[280px] w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}
