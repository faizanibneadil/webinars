import React from 'react'

import {
  PageSkeleton,
  Skeleton,
  SkeletonLine,
  SkeletonPanel,
  SkeletonRows,
  SkeletonStatGrid,
  SkeletonText,
} from '@/components/ui/Skeleton'

/** Admin overview while it loads: stat tiles, requests, classes, status and links. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading overview…" header={{ title: 220, subtitle: '50%' }}>
      <div className="admin-overview">
        <SkeletonStatGrid />
        <div className="split">
          <div className="admin-main">
            <SkeletonPanel title={150} flush action={88}>
              <SkeletonRows count={2} lead="none" side={152} />
            </SkeletonPanel>
            <SkeletonPanel title={110} flush action={104}>
              <SkeletonRows count={4} side={84} />
            </SkeletonPanel>
          </div>
          <div className="admin-aside">
            <SkeletonPanel title={110}>
              <div className="admin-status">
                <Skeleton className="skel-pill" width={96} />
                <SkeletonText lines={2} />
              </div>
            </SkeletonPanel>
            <SkeletonPanel title={100} flush>
              <ul className="admin-links">
                {[72, 104].map((w) => (
                  <li key={w}>
                    <span className="skel-link">
                      <SkeletonLine width={w} />
                    </span>
                  </li>
                ))}
              </ul>
            </SkeletonPanel>
          </div>
        </div>
      </div>
    </PageSkeleton>
  )
}
