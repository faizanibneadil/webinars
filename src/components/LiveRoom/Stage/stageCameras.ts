import type { Person } from '../people'
import type { BubbleSlot } from './bubblePosition'

export type StageCamera = { person: Person; slot: BubbleSlot }

const SLOTS: BubbleSlot[] = ['host', 'coHost']

/** Co-hosts in account order: the same on every screen, whatever their display names. */
const byAccount = (a: Person, b: Person) =>
  (a.appUserId ?? Number.MAX_SAFE_INTEGER) - (b.appUserId ?? Number.MAX_SAFE_INTEGER) ||
  a.userId.localeCompare(b.userId)

/**
 * The teachers' cameras on the stage, at most two: the class host and one co-host, each only
 * while their camera is on. The host takes the host spot; with the host away, two co-hosts
 * share both spots. A camera already on the stage (`shown`) keeps its spot and is not pushed
 * off by another teacher turning a camera on, so bubbles do not jump or swap; a co-host alone
 * takes the co-host spot. Newcomers to the stage are picked in account order.
 */
export const stageCameras = (
  people: Person[],
  hostId: number | null,
  shown: StageCamera[] = [],
): StageCamera[] => {
  const cameras = people.filter((p) => p.presenter && p.video)
  const host = cameras.find((p) => hostId !== null && p.appUserId === hostId)
  const before = new Map(shown.map((c) => [c.person.userId, c.slot]))
  const coHosts = cameras
    .filter((p) => p !== host)
    .sort((a, b) => Number(before.has(b.userId)) - Number(before.has(a.userId)) || byAccount(a, b))
    .slice(0, host ? 1 : 2)

  if (host) return [{ person: host, slot: 'host' }, ...coHosts.map((person) => ({ person, slot: 'coHost' as const }))]
  if (coHosts.length === 1) {
    return [{ person: coHosts[0], slot: before.get(coHosts[0].userId) ?? 'coHost' }]
  }
  // Two co-hosts: each keeps the spot it had, a newcomer takes the free one
  const kept = coHosts.map((p) => before.get(p.userId))
  const free = SLOTS.filter((s) => !kept.includes(s))
  return coHosts
    .map((person, i): StageCamera => ({ person, slot: kept[i] ?? free.shift()! }))
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot))
}
