import type { CollectionBeforeChangeHook } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { addedIds } from '@/utilities/addedIds'
import { assertStudents } from '@/utilities/assertStudents'
import { assertTeachers } from '@/utilities/assertTeachers'
import { canManageCourse } from '@/utilities/canManageCourse'
import { fail } from '@/utilities/fail'
import { relId } from '@/utilities/relId'
import { toIds } from '@/utilities/toIds'

/** Host, co-hosts, students, start time and course rules for every create/update. */
export const enforceWebinar: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const isAdmin = checkIsAdmin(req.user)

  // Host = creator; only admins can choose or change the host
  if (operation === 'create') {
    if (!(isAdmin && data.host) && req.user) data.host = req.user.id
  } else if (!isAdmin && originalDoc) {
    data.host = relId(originalDoc.host)
  }
  const host = relId(data.host ?? originalDoc?.host)
  // Checked when the host is set or changed. A class whose host later lost teacher access
  // must still be editable (cancel it, move it, or hand it to another teacher).
  if (host && (operation === 'create' || host !== relId(originalDoc?.host)))
    await assertTeachers(req, 'webinars', 'host', [host])

  if (data.coHosts !== undefined) {
    const coHosts = toIds(data.coHosts).filter((id) => id !== host)
    data.coHosts = coHosts
    await assertTeachers(req, 'webinars', 'coHosts', addedIds(coHosts, originalDoc?.coHosts))
  }

  if (data.selectedStudents !== undefined) {
    data.selectedStudents = [...new Set(toIds(data.selectedStudents))]
    const added = addedIds(data.selectedStudents, originalDoc?.selectedStudents)
    await assertStudents(req, 'webinars', added)
  }

  // Whole minutes only
  if (data.duration !== undefined && data.duration !== null && !Number.isInteger(data.duration)) {
    fail(req, 'webinars', 'duration', 'Use whole minutes (for example 45).')
  }

  // A new or moved start time can't be in the past (5 minutes of slack for slow forms), and
  // neither can the old one of a draft that is scheduled now.
  // Ended/cancelled classes, admins and server code (no user) are not checked.
  const status = data.status ?? originalDoc?.status
  const startChanged =
    data.startTime !== undefined &&
    (operation === 'create' ||
      new Date(data.startTime).getTime() !== new Date(originalDoc?.startTime).getTime())
  const scheduledNow = data.status === 'scheduled' && originalDoc?.status !== 'scheduled'
  const checkStart = startChanged || scheduledNow
  if (checkStart && req.user && !isAdmin && status !== 'ended' && status !== 'cancelled') {
    const start = new Date(data.startTime ?? originalDoc?.startTime).getTime()
    if (Number.isFinite(start) && start < Date.now() - 5 * 60_000) {
      fail(req, 'webinars', 'startTime', 'Pick a start time in the future.')
    }
  }

  // A teacher can only put a class into a course they run
  const course = relId(data.course !== undefined ? data.course : originalDoc?.course)
  const courseChanged = data.course !== undefined && course !== relId(originalDoc?.course)
  if (course && courseChanged && !isAdmin && req.user) {
    if (!(await canManageCourse(req, course))) {
      fail(req, 'webinars', 'course', 'You can only add classes to a course you teach.')
    }
  }

  const accessMode = data.accessMode ?? originalDoc?.accessMode
  if (accessMode === 'course' && !course) {
    fail(req, 'webinars', 'accessMode', '"Same as the course" needs a course.')
  }
  return data
}
