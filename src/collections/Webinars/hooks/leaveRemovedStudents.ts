import type { CollectionBeforeChangeHook } from 'payload'

/**
 * A save writes back the whole class as it was read, so it would undo a student's removal made
 * in between. Left out here, the list stays as it is: only setStudentRemoved changes it.
 */
export const leaveRemovedStudents: CollectionBeforeChangeHook = ({ data, operation }) => {
  if (operation === 'update') delete data.removedStudents
  return data
}
