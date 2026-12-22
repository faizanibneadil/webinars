import type { CollectionBeforeDeleteHook } from 'payload'
import { APIError } from 'payload'

/**
 * Attendance rows cannot exist without their student, so the database refuses to delete such an
 * account. Refuse it here first, before a later hook deletes the notes of an account that stays.
 */
export const keepUsersWithAttendance: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'attendance',
    where: { student: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      'This person has attended classes. Delete their attendance records first.',
      400,
      null,
      true,
    )
  }
}
