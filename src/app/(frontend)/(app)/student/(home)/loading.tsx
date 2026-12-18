import React from 'react'

import { PageSkeleton, SkeletonHero, SkeletonRows, SkeletonSection } from '@/components/ui/Skeleton'

/** Student home while it loads: greeting, next class, Coming up, New recordings, Your requests. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading your classes…" header={{ title: 160, actions: [136] }}>
      <SkeletonHero className="student-hero" />
      <div className="home-grid">
        <div className="home-main">
          <SkeletonSection title={110}>
            <SkeletonRows count={3} />
          </SkeletonSection>
          <SkeletonSection title={140}>
            <SkeletonRows count={2} />
          </SkeletonSection>
        </div>
        <div className="home-aside">
          <SkeletonSection title={130} action={false}>
            <SkeletonRows count={2} lead="none" side={72} />
          </SkeletonSection>
        </div>
      </div>
    </PageSkeleton>
  )
}
