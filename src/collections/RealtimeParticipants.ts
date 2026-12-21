import type { CollectionConfig } from 'payload'

// RealtimeKit participant tokens, one row per (class, user). POST /join reuses a stored token
// until shortly before it expires, so a reload or rejoin makes no RealtimeKit API call
// (the API is rate limited for the whole account). Written and read only by server code
// (overrideAccess): tokens are secrets, so nobody can read them through the API, not even
// admins. See src/lib/realtimekit/participantTokens.ts.

const nobody = () => false

export const RealtimeParticipants: CollectionConfig = {
  slug: 'realtime-participants',
  admin: { hidden: true, useAsTitle: 'key' },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  // Server-only rows: no createdBy/updatedBy (saves a relationship write per join)
  authorship: false,
  fields: [
    /** `${webinarId}:${userId}` */
    { name: 'key', type: 'text', required: true, unique: true, index: true },
    // Plain ids, not relationships: no foreign keys, so these rows never block deleting a
    // class or a user (stale rows are harmless: the meeting id and user stamp must match)
    { name: 'webinarId', type: 'number', required: true, index: true },
    { name: 'userId', type: 'number', required: true },
    /** The user's createdAt: a later user who gets a reused id never matches */
    { name: 'userStamp', type: 'text' },
    /** The RealtimeKit meeting the participant belongs to */
    { name: 'meetingId', type: 'text', required: true },
    { name: 'participantId', type: 'text', required: true },
    /** Preset the participant has in RealtimeKit */
    { name: 'preset', type: 'text', required: true },
    /** Cleared when the class ends, so the next join gets a fresh token (refresh, not add) */
    { name: 'token', type: 'text' },
    { name: 'expiresOn', type: 'date' },
  ],
  versions: false,
}
