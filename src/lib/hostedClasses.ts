import type { Where } from 'payload'

/** Classes hosted by these people that students could still walk into (live or scheduled). */
export const activeHostedWhere = (hostIds: number[]): Where => ({
  and: [{ host: { in: hostIds } }, { status: { in: ['live', 'scheduled'] } }],
})
