import type { PayloadRequest, Where } from 'payload'

import { checkCanTeach } from '@/access/utilities'
import { type ActionResult, fail, ok } from '../lib/actionResult'

// People pickers for the teacher dashboard. Users can only read their own account through
// the normal API, so teachers use this to find students (selected-students access) and
// other approved teachers (co-hosts). Only id, name and username are returned.
//
// Only students and approved teachers are ever returned (never admins, pending or rejected
// accounts), so a teacher can't use this to list other kinds of accounts.
// Used by GET /api/directory/users (src/endpoints/directory.ts) and the searchPeople action.

const MAX_IDS = 100

export type DirectoryUser = { id: number; name: string | null; username: string; kind: string }

/**
 * `ids`: names for known ids (max 100). Otherwise up to 20 matches of `kind` for the text
 * `q`, leaving out `exclude` (people already picked).
 */
export type DirectoryQuery = {
  ids?: string | number[] | null
  kind?: string | null
  q?: string | null
  exclude?: string | number[] | null
}

const teacherWhere: Where = {
  and: [{ role: { equals: 'teacher' } }, { teacherStatus: { equals: 'approved' } }],
}
const studentWhere: Where = { role: { equals: 'student' } }

const parseIds = (value: string | number[] | null | undefined, max: number): number[] =>
  [
    ...new Set(
      (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].slice(0, max)

export const searchDirectory = async (
  req: PayloadRequest,
  query: DirectoryQuery,
): Promise<ActionResult<{ docs: DirectoryUser[] }>> => {
  if (!req.user) return fail(401, 'Please log in.')
  if (!checkCanTeach(req.user)) return fail(403, 'Only approved teachers can do this.')

  let where: Where
  let limit = 20
  if (query.ids !== undefined && query.ids !== null) {
    const ids = parseIds(query.ids, MAX_IDS)
    if (!ids.length) return ok({ docs: [] })
    where = { and: [{ id: { in: ids } }, { or: [studentWhere, teacherWhere] }] }
    limit = ids.length
  } else {
    const kind = query.kind === 'teacher' ? 'teacher' : 'student'
    const q = String(query.q || '')
      .trim()
      .slice(0, 60)
    const parts: Where[] = [kind === 'teacher' ? teacherWhere : studentWhere]
    if (q) parts.push({ or: [{ name: { like: q } }, { username: { like: q.toLowerCase() } }] })
    // Already-picked people are left out so the 20 results are all new
    const exclude = parseIds(query.exclude, 500)
    if (exclude.length) parts.push({ id: { not_in: exclude } })
    where = { and: parts }
  }

  const res = await req.payload.find({
    collection: 'users',
    where,
    limit,
    depth: 0,
    sort: 'name',
    overrideAccess: true,
    select: { name: true, username: true, role: true, teacherStatus: true },
    req,
  })
  const docs: DirectoryUser[] = res.docs.map((u) => ({
    id: Number(u.id),
    name: u.name ?? null,
    username: u.username as string,
    kind: u.role === 'teacher' ? 'teacher' : 'student',
  }))
  return ok({ docs })
}
