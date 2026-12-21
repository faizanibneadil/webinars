import type { CollectionAfterChangeHook } from 'payload'

import { isFirstRegister } from '../utilities/isFirstRegister'

/**
 * Race guard for the first admin: if two first-register calls ran at the same time,
 * only the oldest admin stays admin; any later one is turned into a student.
 */
export const settleFirstAdmin: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'create' || doc.role !== 'admin' || !isFirstRegister(req)) return doc
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
    req,
    where: { and: [{ role: { equals: 'admin' } }, { id: { less_than: doc.id } }] },
  })
  if (totalDocs === 0) return doc
  return req.payload.update({
    collection: 'users',
    id: doc.id,
    data: { role: 'student', teacherStatus: 'none' },
    overrideAccess: true,
    context: { allowRoleChange: true },
    req,
  })
}
