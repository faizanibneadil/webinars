import { getPayloadClient } from './getPayloadClient'
import { idsOf } from './idsOf'
import { parseRelId } from './parseRelId'

/**
 * The picks of a class or course exactly as stored, for its edit form. A populated read leaves
 * out docs that are in the trash, so saving the form would drop them for good. Server only:
 * the page has already checked that this person may edit the doc.
 */
export const getSavedPicks = async (collection: 'courses' | 'webinars', id: number) => {
  const payload = await getPayloadClient()
  const doc = await payload.findByID({
    collection,
    id,
    depth: 0,
    overrideAccess: true,
    select: { thumbnail: true, selectedStudents: true, coHosts: true },
  })
  return {
    thumbnail: parseRelId(doc.thumbnail),
    students: idsOf(doc.selectedStudents),
    coHosts: idsOf(doc.coHosts),
  }
}
