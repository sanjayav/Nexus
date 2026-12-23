import { Skeleton, SkeletonLines } from '../../../ui'

/** Matches the loaded page: one centre column with breadcrumb, title, facts row, then the form. */
export default function EntrySkeleton() {
  return (
    <div aria-hidden className="mx-auto w-full max-w-[760px]">
      <div className="mb-8 space-y-3">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <Skeleton className="h-10 w-[360px] max-w-full" />
      <div className="mt-8">
        <SkeletonLines lines={5} />
      </div>
    </div>
  )
}
