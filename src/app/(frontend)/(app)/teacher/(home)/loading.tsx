import React from 'react'

import {
  PageSkeleton,
  SkeletonHero,
  SkeletonRows,
  SkeletonSection,
  SkeletonStatGrid,
} from '@/components/ui/Skeleton'

/** Teacher dashboard while it loads: next class, stat tiles, Coming up and Your courses. */
export default function Loading() {
  return (
    <PageSkeleton
      label="Loading your dashboard…"
      header={{ title: 220, subtitle: '48%', actions: [112, 104] }}
    >
      <div className="teacher-home">
        <SkeletonHero />
        <SkeletonStatGrid />
        <div className="split">
          <div>
            <SkeletonSection title={110}>
              <SkeletonRows count={4} side={84} rowClassName="class-row" />
            </SkeletonSection>
          </div>
          <SkeletonSection title={120}>
            <SkeletonRows count={3} lead="thumb" />
          </SkeletonSection>
        </div>
      </div>
    </PageSkeleton>
  )
}
