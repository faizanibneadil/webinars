import { getPayloadClient } from './getPayloadClient'
import { activeHostedWhere } from './activeHostedWhere'
import { parseRelId } from './parseRelId'

/** Live or scheduled classes each of these people hosts (for the "remove teacher" step). */
export const countActiveHostedClasses = async (hostIds: number[]): Promise<Map<number, number>> => {
  const counts = new Map<number, number>()
  if (!hostIds.length) return counts
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'webinars',
    where: activeHostedWhere(hostIds),
    limit: 2000,
    pagination: false,
    depth: 0,
    select: { host: true },
    overrideAccess: true,
  })
  for (const w of docs) {
    const host = parseRelId(w.host)
    if (host !== null) counts.set(host, (counts.get(host) ?? 0) + 1)
  }
  return counts
}
