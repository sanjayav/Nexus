import { Skeleton, SkeletonCard } from '../../../ui'

/** Matches the loaded page: breadcrumb, title, facts row, then form + aside. */
export default function EntrySkeleton() {
  return (
    <div aria-hidden>
      <div className="mb-8 space-y-3">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <SkeletonCard className="h-[460px]" />
        <SkeletonCard className="h-[460px]" />
      </div>
    </div>
  )
}
