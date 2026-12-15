import React from 'react'

const labels: Record<string, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  live: 'Live now',
  ended: 'Ended',
  cancelled: 'Cancelled',
  pending: 'Waiting',
  approved: 'Approved',
  rejected: 'Rejected',
  removed: 'Access removed',
  missed: 'Start time passed',
}

export const StatusPill = ({ status }: { status: string }) => (
  <span className={`status status-${status}`}>{labels[status] ?? status}</span>
)
