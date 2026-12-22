import type { CollectionBeforeDeleteHook } from 'payload'
import { APIError } from 'payload'

/**
 * Attendance rows (also those in the trash) cannot exist without their student, so the database
 * refuses to delete such an account. Refuse it here first, before a later hook deletes the notes
 * of an account that stays.
 */
export const keepUsersWithAttendance: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'attendance',
    where: { student: { equals: id } },
    trash: true,
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      'This person has attended classes. Keep the account in the trash, or permanently delete their attendance records first.',
      400,
      null,
      true,
    )
  }
}
