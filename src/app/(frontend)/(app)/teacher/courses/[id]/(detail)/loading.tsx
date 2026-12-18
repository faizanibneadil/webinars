import React from 'react'

import { PageSkeleton, SkeletonFacts, SkeletonPanel, SkeletonRows } from '@/components/ui/Skeleton'

/** Teacher course page while it loads: Classes panel and Details. */
export default function Loading() {
  return (
    <PageSkeleton
      label="Loading course…"
      header={{ back: true, title: '40%', subtitle: '30%', actions: [112] }}
    >
      <div className="split detail-split">
        <div className="stack">
          <SkeletonPanel title={70} flush action={112}>
            <SkeletonRows count={4} side={84} rowClassName="class-row" />
          </SkeletonPanel>
        </div>
        <aside className="stack">
          <SkeletonPanel title={70}>
            <SkeletonFacts count={3} />
          </SkeletonPanel>
        </aside>
      </div>
    </PageSkeleton>
  )
}
