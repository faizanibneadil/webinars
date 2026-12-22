import type { CollectionBeforeChangeHook } from 'payload'

import { isTrashAttempt } from '@/utilities/isTrashAttempt'

import { assertNoClasses } from '../utilities/assertNoClasses'

/** A course with classes can't go to the trash: the classes would lose their access rules. */
export const blockTrashWithClasses: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (isTrashAttempt(data) && originalDoc && !originalDoc.deletedAt)
    await assertNoClasses(req, originalDoc.id)
  return data
}
