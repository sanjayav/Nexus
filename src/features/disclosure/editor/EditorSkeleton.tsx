import { Skeleton } from '../../../ui'

/** Loading layout of the three-pane editor (matches the final geometry). */
export default function EditorSkeleton() {
  return (
    <div className="flex h-full flex-col" aria-hidden>
      <div className="space-y-3 border-b border-[var(--border-subtle)] px-6 py-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-6 w-12" />
          <Skeleton className="h-5 w-56" />
          <div className="flex-1" />
          <Skeleton className="h-8 w-28" />
        </div>
        <Skeleton className="h-1.5 w-full" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[264px] space-y-3 border-r border-[var(--border-subtle)] p-3 lg:block">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
        <div className="mx-auto max-w-[820px] flex-1 space-y-6 p-10">
          <Skeleton className="h-7 w-1/3" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-11 w-52" />
            </div>
          ))}
        </div>
        <div className="hidden w-[380px] space-y-3 border-l border-[var(--border-subtle)] p-5 xl:block">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  )
}
