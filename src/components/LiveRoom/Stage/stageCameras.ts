import type { Person } from '../people'
import type { BubbleSlot } from './bubblePosition'

export type StageCamera = { person: Person; slot: BubbleSlot }

/**
 * The teachers' cameras on the stage, at most two: the class host and one co-host, each only
 * while their camera is on. The host takes the host spot; a co-host alone keeps the co-host
 * spot, so a bubble does not jump when the host turns the camera on or off. With the host
 * away, two co-hosts share both spots. Every client picks from the same list in the same
 * order, so everyone sees the same people in the same places.
 */
export const stageCameras = (people: Person[], hostId: number | null): StageCamera[] => {
  const cameras = people.filter((p) => p.presenter && p.video)
  const host = cameras.find((p) => hostId !== null && p.appUserId === hostId)
  const coHosts = cameras.filter((p) => p !== host)
  if (host) {
    const coHost = coHosts[0]
    return coHost
      ? [
          { person: host, slot: 'host' },
          { person: coHost, slot: 'coHost' },
        ]
      : [{ person: host, slot: 'host' }]
  }
  if (coHosts.length === 1) return [{ person: coHosts[0], slot: 'coHost' }]
  return coHosts
    .slice(0, 2)
    .map((person, i): StageCamera => ({ person, slot: i === 0 ? 'host' : 'coHost' }))
}
