import React from 'react'

import {
  PageSkeleton,
  SkeletonFacts,
  SkeletonPanel,
  SkeletonRows,
  SkeletonText,
} from '@/components/ui/Skeleton'

/** Student class page while it loads: header, About, Recordings and Details. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading class…" header={{ back: true, title: '46%', subtitle: '34%' }}>
      <div className="detail-grid">
        <div className="detail-main">
          <SkeletonPanel title={130}>
            <SkeletonText lines={3} />
          </SkeletonPanel>
          <SkeletonPanel title={100} flush>
            <SkeletonRows count={1} />
          </SkeletonPanel>
        </div>
        <aside className="detail-aside">
          <SkeletonPanel title={70}>
            <SkeletonFacts count={6} />
          </SkeletonPanel>
        </aside>
      </div>
    </PageSkeleton>
  )
}
