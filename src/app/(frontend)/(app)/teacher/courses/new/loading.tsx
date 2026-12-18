import React from 'react'

import { PageSkeleton, SkeletonFormBar, SkeletonSettingsPanel } from '@/components/ui/Skeleton'

/** New course while it loads: the settings form (main panel, side panels, save bar). */
export default function Loading() {
  return (
    <PageSkeleton label="Loading form…" header={{ back: true, title: 140, subtitle: '30%' }}>
      <div className="settings-form">
        <div className="settings-grid">
          <SkeletonSettingsPanel fields={2} textarea media />
          <div className="settings-side">
            <SkeletonSettingsPanel fields={3} />
          </div>
        </div>
        <SkeletonFormBar buttons={[128]} />
      </div>
    </PageSkeleton>
  )
}
