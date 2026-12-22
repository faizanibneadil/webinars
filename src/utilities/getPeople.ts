import { getPayloadClient } from './getPayloadClient'

export type Person = { id: number; name: string | null; username: string }

/** Names for user ids (teachers can't read other users through the API). Server only. */
export const getPeople = async (
  ids: (number | null | undefined)[],
): Promise<Map<number, Person>> => {
  const unique = [...new Set(ids.filter((v): v is number => typeof v === 'number'))]
  const map = new Map<number, Person>()
  if (!unique.length) return map
  const payload = await getPayloadClient()
  // One query: the D1 adapter sends an `in` list as a single JSON parameter (no 100 limit)
  const res = await payload.find({
    collection: 'users',
    where: { id: { in: unique } },
    // Old attendance and class lists keep the names of people whose account was deleted
    trash: true,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { name: true, username: true },
  })
  for (const u of res.docs) {
    map.set(Number(u.id), {
      id: Number(u.id),
      name: u.name ?? null,
      username: u.username as string,
    })
  }
  return map
}
