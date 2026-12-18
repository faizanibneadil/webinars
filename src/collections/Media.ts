import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionConfig,
  UploadConfig,
  Where,
} from 'payload'

import { checkIsAdmin, isAdminField, isAdminOrApprovedTeacher, isAdminOrOwner } from '../access'
import {
  canManageWebinar,
  getAccessScope,
  recordingStudentWhereAt,
  relId,
  webinarStaffWhereAt,
} from '../access/webinars'
import { fail } from './shared'

// Media holds uploads, including class recordings. Files are NOT public by default.
// Who can read a file:
//   - admins, and the uploader (owner)
//   - staff (host, co-hosts, course staff) of the linked webinar
//   - students, only when "Show to students" is on and the recording rule allows it
//     (recordingStudentWhere): classes open to everyone -> only students who joined the
//     class; classes for specific students -> every student allowed into the class
//   - anyone, for files marked "Public image" (thumbnails); never for webinar recordings
const read: Access = async ({ req, data, isReadingStaticFile }) => {
  if (!req.user) return { isPublic: { equals: true } }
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
    if (file.isPublic) return { isPublic: { equals: true } }
  }

  // The webinar rules are applied through the `webinar` relationship (a join), so no list
  // of webinar ids is loaded, however many classes there are.
  const scope = await getAccessScope(req, req.user)
  const parts: Where[] = [{ isPublic: { equals: true } }, { owner: { equals: req.user.id } }]
  const staff = webinarStaffWhereAt(scope, 'webinar')
  if (staff) parts.push(staff)
  const student = recordingStudentWhereAt(scope, 'webinar')
  if (student) parts.push({ and: [{ showToStudents: { equals: true } }, student] })
  return { or: parts }
}

/** Owner, or staff of the linked webinar (e.g. to toggle "Show to students") */
const update: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const staff = webinarStaffWhereAt(await getAccessScope(req, req.user), 'webinar')
  return { or: [{ owner: { equals: req.user.id } }, ...(staff ? [staff] : [])] }
}

/** Upload size limit for everyone but admins (recordings are written by server code, not here) */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

const enforceMedia: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  const isAdmin = checkIsAdmin(req.user)
  const size = Number(req.file?.size ?? data.filesize ?? 0)
  if (req.user && !isAdmin && req.file && size > MAX_UPLOAD_BYTES) {
    fail(req, 'media', 'file', 'Files must be under 5 MB.')
  }

  if (operation === 'update' && originalDoc && req.user && !isAdmin) {
    const isOwner = relId(originalDoc.owner) === Number(req.user.id)
    if (!isOwner) {
      // Webinar staff who don't own the file may only change "Show to students" (and alt text)
      data.webinar = relId(originalDoc.webinar)
      data.isPublic = Boolean(originalDoc.isPublic)
    }
    // Once a file was a class recording, only an admin can make it public
    if (relId(originalDoc.webinar)) data.isPublic = false
  }

  const webinar = relId(data.webinar !== undefined ? data.webinar : originalDoc?.webinar)
  const changed = data.webinar !== undefined && webinar !== relId(originalDoc?.webinar)
  if (webinar && changed && req.user && !isAdmin) {
    if (!(await canManageWebinar(req, webinar))) {
      fail(req, 'media', 'webinar', 'You can only link files to a webinar you run.')
    }
  }
  // Recordings are never public
  if (webinar) data.isPublic = false
  return data
}

/**
 * Runs before the R2 file handler (which copies these headers into its response). Only
 * public images may be kept by shared caches; recordings and other protected files must
 * never be stored by a browser or proxy cache. Returns nothing, so the next handler serves
 * the file. When Payload gives no document (e.g. an admin read), we assume protected.
 */
export const mediaCacheHeaders: NonNullable<UploadConfig['handlers']>[number] = (
  _req,
  { doc, headers },
) => {
  const isPublic = Boolean(doc && (doc as { isPublic?: boolean | null }).isPublic)
  headers.set('Cache-Control', isPublic ? 'public, max-age=3600' : 'private, no-store')
  return undefined
}

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read,
    create: isAdminOrApprovedTeacher,
    update,
    delete: isAdminOrOwner('owner'),
  },
  admin: {
    defaultColumns: ['filename', 'alt', 'owner', 'webinar', 'showToStudents', 'createdAt'],
  },
  hooks: {
    beforeChange: [enforceMedia],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: {
        update: isAdminField,
      },
      admin: {
        position: 'sidebar',
        description: 'Who uploaded this file. Set automatically.',
      },
      hooks: {
        beforeChange: [
          ({ operation, value, req }) => {
            // On upload the owner is always the uploader, unless an admin picks someone
            if (operation === 'create' && req.user && !(req.user.role === 'admin' && value)) {
              return req.user.id
            }
            return value
          },
        ],
      },
    },
    {
      name: 'webinar',
      type: 'relationship',
      relationTo: 'webinars',
      index: true,
      admin: {
        position: 'sidebar',
        description: 'For class recordings: the webinar this file belongs to.',
      },
    },
    {
      name: 'showToStudents',
      label: 'Show to students',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Allow students of the linked webinar to watch/download this recording.',
      },
    },
    {
      name: 'isPublic',
      label: 'Public image',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Anyone can see it (e.g. course/webinar thumbnails). Never for recordings.',
      },
    },
    {
      name: 'recordingId',
      label: 'RealtimeKit recording ID',
      type: 'text',
      index: true,
      // Set by the recording webhook (server code) only
      access: { create: () => false, update: () => false },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordingId),
      },
    },
    {
      name: 'recordingDuration',
      label: 'Recording length (seconds)',
      type: 'number',
      access: { create: () => false, update: () => false },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordingId),
      },
    },
  ],
  upload: {
    // These are not supported on Workers yet due to lack of sharp
    crop: false,
    focalPoint: false,
    handlers: [mediaCacheHeaders],
  },
}
