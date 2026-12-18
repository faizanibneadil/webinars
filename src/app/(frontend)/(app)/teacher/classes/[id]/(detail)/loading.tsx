import React from 'react'

import { PageSkeleton, SkeletonFacts, SkeletonPanel, SkeletonText } from '@/components/ui/Skeleton'

/** Teacher class page while it loads: header with date block, About, Recordings and Details. */
export default function Loading() {
  return (
    <PageSkeleton
      label="Loading class…"
      header={{ back: true, lead: true, title: '40%', subtitle: '36%', actions: [64, 112] }}
    >
      <div className="split detail-split">
        <div className="stack">
          <SkeletonPanel title={130}>
            <SkeletonText lines={2} />
          </SkeletonPanel>
          <SkeletonPanel title={100}>
            <SkeletonText lines={2} />
          </SkeletonPanel>
        </div>
        <aside className="stack">
          <SkeletonPanel title={70}>
            <SkeletonFacts count={7} />
          </SkeletonPanel>
        </aside>
      </div>
    </PageSkeleton>
  )
}
