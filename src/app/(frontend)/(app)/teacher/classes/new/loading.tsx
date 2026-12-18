import React from 'react'

import { PageSkeleton, SkeletonFormBar, SkeletonSettingsPanel } from '@/components/ui/Skeleton'

/** New class while it loads: the settings form (main panel, side panels, save bar). */
export default function Loading() {
  return (
    <PageSkeleton label="Loading form…" header={{ back: true, title: 130, subtitle: '36%' }}>
      <div className="settings-form">
        <div className="settings-grid">
          <SkeletonSettingsPanel fields={4} textarea media />
          <div className="settings-side">
            <SkeletonSettingsPanel fields={3} />
            <SkeletonSettingsPanel switches={4} />
          </div>
        </div>
        <SkeletonFormBar buttons={[120, 128]} />
      </div>
    </PageSkeleton>
  )
}
