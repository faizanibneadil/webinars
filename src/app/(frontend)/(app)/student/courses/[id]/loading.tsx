import React from 'react'

import {
  PageSkeleton,
  SkeletonFacts,
  SkeletonPanel,
  SkeletonRows,
  SkeletonText,
} from '@/components/ui/Skeleton'

/** Student course page while it loads: header, About, Classes and Details. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading course…" header={{ back: true, title: '42%' }}>
      <div className="detail-grid">
        <div className="detail-main">
          <SkeletonPanel title={140}>
            <SkeletonText lines={2} />
          </SkeletonPanel>
          <SkeletonPanel title={70} flush>
            <SkeletonRows count={4} />
          </SkeletonPanel>
        </div>
        <aside className="detail-aside">
          <SkeletonPanel title={70}>
            <SkeletonFacts count={3} />
          </SkeletonPanel>
        </aside>
      </div>
    </PageSkeleton>
  )
}
