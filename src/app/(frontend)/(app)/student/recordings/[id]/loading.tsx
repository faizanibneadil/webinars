import React from 'react'

import {
  PageSkeleton,
  Skeleton,
  SkeletonFacts,
  SkeletonPanel,
  SkeletonText,
} from '@/components/ui/Skeleton'

/** Recording page while it loads: the 16:9 player, help text and Details. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading recording…" header={{ back: true, title: '44%' }}>
      <div className="player skel-player">
        <Skeleton dark className="skel-media" />
      </div>
      <div className="detail-grid">
        <div className="detail-main">
          <p className="watch-help">
            <SkeletonText lines={2} />
          </p>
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
