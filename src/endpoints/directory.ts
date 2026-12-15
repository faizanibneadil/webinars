import type { Endpoint, Where } from 'payload'

import { checkCanTeach } from '../access'

// People pickers for the teacher dashboard. Users can only read their own account through
// the normal REST API, so teachers use this to find students (selected-students access) and
// other approved teachers (co-hosts). Only id, name and username are returned.
//
//   GET /api/directory/users?kind=student|teacher&q=<text>[&exclude=1,2]   up to 20 matches
//   GET /api/directory/users?ids=1,2,3                       names for known ids (max 100)
//
// Only students and approved teachers are ever returned (never admins, pending or rejected
// accounts), so a teacher can't use this to list other kinds of accounts.

const MAX_IDS = 100

export type DirectoryUser = { id: number; name: string | null; username: string; kind: string }

const teacherWhere: Where = {
  and: [{ role: { equals: 'teacher' } }, { teacherStatus: { equals: 'approved' } }],
}
const studentWhere: Where = { role: { equals: 'student' } }

const parseIds = (value: string | null, max: number): number[] =>
  [
    ...new Set(
      (value || '')
        .split(',')
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].slice(0, max)

export const directoryEndpoint: Endpoint = {
  path: '/directory/users',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Please log in.' }, { status: 401 })
    if (!checkCanTeach(req.user)) {
      return Response.json({ error: 'Only approved teachers can do this.' }, { status: 403 })
    }

    const url = new URL(req.url || '', 'http://local')
    const idsParam = url.searchParams.get('ids')
    const kind = url.searchParams.get('kind') === 'teacher' ? 'teacher' : 'student'
    const q = (url.searchParams.get('q') || '').trim().slice(0, 60)

    let where: Where
    let limit = 20
    if (idsParam !== null) {
      const ids = parseIds(idsParam, MAX_IDS)
      if (!ids.length) return Response.json({ docs: [] })
      where = { and: [{ id: { in: ids } }, { or: [studentWhere, teacherWhere] }] }
      limit = ids.length
    } else {
      const parts: Where[] = [kind === 'teacher' ? teacherWhere : studentWhere]
      if (q) parts.push({ or: [{ name: { like: q } }, { username: { like: q.toLowerCase() } }] })
      // Already-picked people are left out so the 20 results are all new
      const exclude = parseIds(url.searchParams.get('exclude'), 500)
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
    return Response.json({ docs })
  },
}
