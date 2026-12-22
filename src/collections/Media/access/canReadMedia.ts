import type { Access, Where } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { notInTrashWhere } from '@/utilities/notInTrashWhere'
import { recordingStudentWhereAt } from '@/utilities/recordingStudentWhereAt'
import { webinarStaffWhereAt } from '@/utilities/webinarStaffWhereAt'

// Media holds uploads, including class recordings. Files are NOT public by default.
// Who can read a file:
//   - admins, and the uploader (owner)
//   - staff (host, co-hosts, course staff) of the linked webinar
//   - students, only when "Show to students" is on and the recording rule allows it
//     (recordingStudentWhere): classes open to everyone -> only students who joined the
//     class; classes for specific students -> every student allowed into the class
//   - anyone, for files marked "Public image" (thumbnails); never for webinar recordings
//
// Files in the trash are for admins only (Payload does not check that for file downloads).
const publicWhere: Where = { and: [notInTrashWhere, { isPublic: { equals: true } }] }

export const canReadMedia: Access = async ({ req, data, isReadingStaticFile }) => {
  if (!req.user) return publicWhere
  if (checkIsAdmin(req.user)) return true

  // A file download (/api/media/file/<name>): public images are by far the most common
  // (thumbnails on every list). One look at the file's row answers those without building
  // the user's access scope.
  const filename = isReadingStaticFile ? (data as { filename?: unknown })?.filename : undefined
  if (typeof filename === 'string' && filename) {
    const file = await req.payload.db.findOne<{ id: number; isPublic?: boolean | null }>({
      collection: 'media',
      where: { filename: { equals: filename } },
      select: { isPublic: true },
      req,
    })
    if (!file) return false
    if (file.isPublic) return publicWhere
  }

  // The webinar rules are applied through the `webinar` relationship (a join), so no list
  // of webinar ids is loaded, however many classes there are.
  const scope = await getAccessScope(req, req.user)
  const parts: Where[] = [{ isPublic: { equals: true } }, { owner: { equals: req.user.id } }]
  const staff = webinarStaffWhereAt(scope, 'webinar')
  if (staff) parts.push(staff)
  const student = recordingStudentWhereAt(scope, 'webinar')
  if (student) parts.push({ and: [{ showToStudents: { equals: true } }, student] })
  return { and: [notInTrashWhere, { or: parts }] }
}
