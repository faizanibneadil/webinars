import { isPresenterPreset } from './types'
import type { Meeting } from './useMeeting'

/** One person in the room, read from the SDK (self or a remote participant). */
export type Person = {
  peerId: string
  /** RealtimeKit participant id: stays the same across reconnects (React keys use it) */
  userId: string
  /** Our app's user id (RealtimeKit custom participant id), when known. */
  appUserId: number | null
  name: string
  isSelf: boolean
  presenter: boolean
  audio: boolean
  video: boolean
  screen: boolean
  stage: string
  onStage: boolean
  /** The SDK participant (video binding, host actions). Null for self. */
  remote: RemoteParticipant | null
}

export type RemoteParticipant = ReturnType<Meeting['participants']['joined']['toArray']>[number]

type Flags = { recorder?: unknown; hiddenParticipant?: unknown; hidden_participant?: unknown }

type SdkPerson = {
  id: string
  userId: string
  name?: string
  presetName?: string
  customParticipantId?: string
  audioEnabled: boolean
  videoEnabled: boolean
  screenShareEnabled: boolean
  stageStatus?: unknown
  flags?: Flags
}

const appId = (v: unknown) => {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

const isHidden = (p: { flags?: Flags }) =>
  Boolean(p.flags?.recorder || p.flags?.hiddenParticipant || p.flags?.hidden_participant)

/** Person snapshots per meeting, by userId: the same object comes back while nothing changed. */
const cache = new WeakMap<object, Map<string, Person>>()

const KEYS: (keyof Person)[] = [
  'peerId',
  'appUserId',
  'name',
  'presenter',
  'audio',
  'video',
  'screen',
  'stage',
  'remote',
]

export function personOf(meeting: Meeting, p: SdkPerson, isSelf: true): Person
export function personOf(meeting: Meeting, p: SdkPerson, isSelf: false): Person | null
export function personOf(meeting: Meeting, p: SdkPerson, isSelf: boolean): Person | null {
  if (!isSelf && isHidden(p)) return null
  let map = cache.get(meeting)
  if (!map) cache.set(meeting, (map = new Map()))
  const presenter = isPresenterPreset(p.presetName)
  const stage = String(
    (isSelf ? (meeting.stage?.status as unknown) : undefined) ?? p.stageStatus ?? '',
  )
  const next: Person = {
    peerId: p.id,
    userId: p.userId,
    appUserId: appId(p.customParticipantId),
    name: p.name || (isSelf ? 'You' : 'Guest'),
    isSelf,
    presenter,
    audio: Boolean(p.audioEnabled),
    video: Boolean(p.videoEnabled),
    screen: Boolean(p.screenShareEnabled),
    stage,
    onStage: stage === 'ON_STAGE' || presenter,
    remote: isSelf ? null : (p as unknown as RemoteParticipant),
  }
  const key = `${isSelf ? 's' : 'r'}:${p.userId}`
  const prev = map.get(key)
  if (prev && KEYS.every((k) => Object.is(prev[k], next[k]))) return prev
  map.set(key, next)
  return next
}

export const sortByName = (a: Person, b: Person) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.userId.localeCompare(b.userId)

type Peer = {
  userId?: string
  customParticipantId?: string
  stageStatus?: unknown
  audioEnabled?: boolean
  flags?: Flags
}

const whoIs = (p: Peer) => String(p.customParticipantId || p.userId)

/** An open mic on stage first, then on stage, then a raised hand: what a teacher can act on. */
const stageRank = (p: Peer) => {
  const stage = String(p.stageStatus ?? 'OFF_STAGE')
  if (stage === 'ON_STAGE') return p.audioEnabled ? 3 : 2
  return stage === 'OFF_STAGE' ? 0 : 1
}

/**
 * The others in the class, each once. The SDK lists connections, not people: a second device,
 * or an old connection the server has not dropped yet, is one more entry for the same person.
 * Keeps the entry on stage (mic on first) or with a raised hand, else the newest.
 */
export function onePerPerson<T extends Peer>(self: Peer, peers: T[]): T[] {
  const people = new Map<string, T>()
  for (const p of peers) {
    if (isHidden(p) || whoIs(p) === whoIs(self)) continue
    const kept = people.get(whoIs(p))
    if (!kept || stageRank(p) >= stageRank(kept)) people.set(whoIs(p), p)
  }
  return [...people.values()]
}

/** Every connection of one person: the SDK mutes and kicks a connection, not a person. */
export const connectionsOf = (meeting: Meeting, p: Person): RemoteParticipant[] =>
  p.remote
    ? meeting.participants.joined.toArray().filter((r) => whoIs(r) === whoIs(p.remote!))
    : []

/** Peer ids of the teachers among these participants. */
export const presenterIds = (list: { id?: string; presetName?: string }[]) =>
  list.filter((p) => isPresenterPreset(p.presetName) && p.id).map((p) => p.id!)

export const initials = (name: string) =>
  name
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?'
