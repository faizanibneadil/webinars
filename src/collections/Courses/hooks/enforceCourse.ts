import type { CollectionBeforeChangeHook } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { addedIds } from '@/utilities/addedIds'
import { assertStudents } from '@/utilities/assertStudents'
import { assertTeachers } from '@/utilities/assertTeachers'
import { relId } from '@/utilities/relId'
import { toIds } from '@/utilities/toIds'

/** Teacher = creator (admins may pick); only admins can hand a course to someone else. */
export const enforceCourse: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const isAdmin = checkIsAdmin(req.user)
  if (operation === 'create') {
    if (!(isAdmin && data.teacher) && req.user) data.teacher = req.user.id
  } else if (!isAdmin && originalDoc) {
    data.teacher = relId(originalDoc.teacher)
  }
  const teacher = relId(data.teacher ?? originalDoc?.teacher)
  // Checked when the teacher is set or changed: a course whose teacher later lost access must
  // still be editable and deletable.
  if (teacher && teacher !== relId(originalDoc?.teacher))
    await assertTeachers(req, 'courses', 'teacher', [teacher])
  if (data.coHosts !== undefined) {
    const coHosts = toIds(data.coHosts).filter((id) => id !== teacher)
    data.coHosts = coHosts
    await assertTeachers(req, 'courses', 'coHosts', addedIds(coHosts, originalDoc?.coHosts))
  }
  if (data.selectedStudents !== undefined) {
    data.selectedStudents = [...new Set(toIds(data.selectedStudents))]
    const added = addedIds(data.selectedStudents, originalDoc?.selectedStudents)
    await assertStudents(req, 'courses', added)
  }
  return data
}
