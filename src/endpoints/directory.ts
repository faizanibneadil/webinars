import type { Endpoint, Where } from 'payload'

import { checkCanTeach } from '../access'

// People pickers for the teacher dashboard. Users can only read their own account through
// the normal REST API, so teachers use this to find students (selected-students access) and
// other approved teachers (co-hosts). Only id, name and username are returned.
//
//   GET /api/directory/users?kind=student|teacher&q=<text>   up to 20 matches
//   GET /api/directory/users?ids=1,2,3                       names for known ids (max 100)

const MAX_IDS = 100

export type DirectoryUser = { id: number; name: string | null; username: string; kind: string }

const teacherWhere: Where = {
  or: [
    { role: { equals: 'admin' } },
    { and: [{ role: { equals: 'teacher' } }, { teacherStatus: { equals: 'approved' } }] },
  ],
}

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
      const ids = [
        ...new Set(
          idsParam
            .split(',')
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      ].slice(0, MAX_IDS)
      if (!ids.length) return Response.json({ docs: [] })
      where = { id: { in: ids } }
      limit = ids.length
    } else {
      const parts: Where[] = [kind === 'teacher' ? teacherWhere : { role: { equals: 'student' } }]
      if (q) parts.push({ or: [{ name: { like: q } }, { username: { like: q.toLowerCase() } }] })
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
      kind:
        u.role === 'admin' || (u.role === 'teacher' && u.teacherStatus === 'approved')
          ? 'teacher'
          : 'student',
    }))
    return Response.json({ docs })
  },
}
