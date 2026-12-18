import React from 'react'

import { PageSkeleton, SkeletonLine, SkeletonRows, SkeletonTabs } from '@/components/ui/Skeleton'

/** My classes while it loads: tabs and a date-grouped list. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading your classes…" header={{ title: 150 }}>
      <SkeletonTabs widths={[68, 36]} />
      <div className="date-groups">
        <section>
          <h2 className="date-group-title">
            <SkeletonLine width={64} />
          </h2>
          <SkeletonRows count={2} />
        </section>
        <section>
          <h2 className="date-group-title">
            <SkeletonLine width={80} />
          </h2>
          <SkeletonRows count={3} />
        </section>
      </div>
    </PageSkeleton>
  )
}
