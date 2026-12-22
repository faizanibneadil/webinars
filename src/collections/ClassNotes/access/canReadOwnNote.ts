import type { Access } from 'payload'

/** Notes are private: only the student who wrote them, not teachers and not admins. */
export const canReadOwnNote: Access = ({ req: { user } }) =>
  user ? { student: { equals: user.id } } : false
