import type { Where } from 'payload'

/** Rough database filter for isUpcoming (old never-started classes are skipped). */
export const upcomingWhere = (): Where => ({
  or: [
    { status: { equals: 'live' } },
    {
      and: [
        { status: { equals: 'scheduled' } },
        // Longest class is 10 h, plus the 6 h grace period of isLongPast
        {
          startTime: {
            greater_than: new Date(Date.now() - 17 * 3600_000).toISOString(),
          },
        },
      ],
    },
  ],
})
