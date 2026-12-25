import type { Where } from 'payload'

import { upcomingSince } from './upcomingSince'

/** Rough database filter for finished classes and those never started (narrow with isUpcoming). */
export const pastWhere = (): Where => ({
  or: [
    { status: { equals: 'ended' } },
    {
      and: [
        { status: { equals: 'scheduled' } },
        // isLongPast needs the start time plus the length to be this old
        { startTime: { less_than: upcomingSince() } },
      ],
    },
  ],
})
