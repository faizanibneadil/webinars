'use client'

// Fine-grained subscriptions to the RealtimeKit meeting.
//
// Each hook reads one slice of the meeting (self, stage people, head count, hands, chat, ...)
// through useSyncExternalStore. A slice listens only to the SDK events that can change it, is
// shared by every component that reads it (one set of SDK listeners per meeting and slice), and
// returns the same object until its content really changes, so React skips the rest. Slices
// that change in bursts (the roster during a join wave) are debounced. A slice listens to the
// SDK only while some component reads it (the roster only while the People panel is open).

import type RealtimeKitClient from '@cloudflare/realtimekit'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'

import { type Person, personOf, presenterIds, sortByName } from './people'
import { isPresenterPreset, WHITEBOARD_PLUGIN_ID } from './types'

export type Meeting = RealtimeKitClient

type Listener = (...args: unknown[]) => void
type EmitterLike = {
  on: (event: string, fn: Listener) => unknown
  off: (event: string, fn: Listener) => unknown
}

/* ---------------- meeting context ---------------- */

const MeetingContext = createContext<Meeting | null>(null)
export const MeetingProvider = MeetingContext.Provider

/** The meeting of the room this component is in. */
export function useMeetingObject(): Meeting {
  const m = useContext(MeetingContext)
  if (!m) throw new Error('useMeetingObject() outside <MeetingProvider>')
  return m
}

/* ---------------- slices ---------------- */

type Source = {
  pick: (m: Meeting) => unknown
  events: string[]
  /** Skip events that cannot change this slice (args are the SDK event's args). */
  filter?: (args: unknown[], m: Meeting) => boolean
}

type SliceSpec<T> = {
  sources: Source[]
  read: (m: Meeting) => T
  equal?: (a: T, b: T) => boolean
  /** Coalesce bursts of events: notify at most once per this many ms. */
  debounceMs?: number
}

class Slice<T> {
  private listeners = new Set<() => void>()
  private offs: (() => void)[] = []
  private value: T | undefined
  private has = false
  private dirty = true
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private meeting: Meeting,
    private spec: SliceSpec<T>,
  ) {}

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    if (this.listeners.size === 1) this.attach()
    return () => {
      this.listeners.delete(cb)
      if (!this.listeners.size) this.detach()
    }
  }

  getSnapshot = (): T => {
    // Unsubscribed slices may be stale: read again
    if (this.dirty || !this.offs.length || !this.has) {
      const next = this.spec.read(this.meeting)
      const equal = this.spec.equal ?? Object.is
      if (!this.has || !equal(this.value as T, next)) {
        this.value = next
        this.has = true
      }
      this.dirty = false
    }
    return this.value as T
  }

  /** Mark stale and tell React (debounced if the slice asks for it). */
  invalidate = () => {
    this.dirty = true
    const ms = this.spec.debounceMs ?? 0
    if (!ms) return this.emit()
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.emit()
    }, ms)
  }

  private emit() {
    this.listeners.forEach((l) => l())
  }

  private attach() {
    for (const src of this.spec.sources) {
      let target: EmitterLike | undefined
      try {
        target = src.pick(this.meeting) as EmitterLike | undefined
      } catch {
        target = undefined
      }
      if (!target || typeof target.on !== 'function') continue
      const fn: Listener = (...args) => {
        if (src.filter && !src.filter(args, this.meeting)) return
        this.invalidate()
      }
      for (const e of src.events) {
        target.on(e, fn)
        this.offs.push(() => target!.off(e, fn))
      }
    }
    this.dirty = true
  }

  private detach() {
    this.offs.forEach((off) => off())
    this.offs = []
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.dirty = true
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const slices = new WeakMap<object, Map<string, Slice<any>>>()

function getSlice<T>(meeting: Meeting, key: string, spec: () => SliceSpec<T>): Slice<T> {
  let map = slices.get(meeting)
  if (!map) slices.set(meeting, (map = new Map()))
  let s = map.get(key) as Slice<T> | undefined
  if (!s) {
    s = new Slice<T>(meeting, spec())
    map.set(key, s)
  }
  return s
}

const noopSubscribe = () => (): void => undefined

/** Read one slice. With enabled=false the slice is not subscribed and returns `fallback`. */
function useSlice<T>(
  meeting: Meeting,
  key: string,
  spec: () => SliceSpec<T>,
  enabled = true,
  fallback?: T,
): T {
  const s = getSlice(meeting, key, spec)
  const value = useSyncExternalStore(
    enabled ? s.subscribe : noopSubscribe,
    enabled ? s.getSnapshot : () => fallback as T,
    enabled ? s.getSnapshot : () => fallback as T,
  )
  return value
}

/* ---------------- equality helpers ---------------- */

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((x, i) => Object.is(x, b[i]))

const sameShallow = <T extends object>(a: T, b: T) => {
  if (a === b) return true
  const ka = Object.keys(a) as (keyof T)[]
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => Object.is(a[k], b[k]))
}

/* ---------------- sources ---------------- */

const SELF_EVENTS = [
  'audioUpdate',
  'videoUpdate',
  'screenShareUpdate',
  'roomJoined',
  'deviceUpdate',
]
const selfSource: Source = { pick: (m) => m.self, events: SELF_EVENTS }
const myStageSource: Source = { pick: (m) => m.stage, events: ['stageStatusUpdate'] }

type Remote = { id?: string; userId?: string; presetName?: string; stageStatus?: unknown }
const onStageRemote = (p: Remote | undefined) =>
  Boolean(p) && (isPresenterPreset(p!.presetName) || String(p!.stageStatus) === 'ON_STAGE')

const remotesOf = (m: Meeting): Remote[] => {
  try {
    return m.participants.joined.toArray() as unknown as Remote[]
  } catch {
    return []
  }
}

/* ---------------- self ---------------- */

const readSelf = (m: Meeting) => personOf(m, m.self as never, true)

/** You, as a Person (mic, camera, share, stage status). */
export function useSelf(meeting: Meeting): Person {
  return useSlice(meeting, 'self', () => ({
    sources: [selfSource, myStageSource],
    read: readSelf,
  }))
}

/* ---------------- stage ---------------- */

const readStage = (m: Meeting): Person[] => {
  const out: Person[] = []
  const me = readSelf(m)
  if (me.onStage) out.push(me)
  for (const p of remotesOf(m)) {
    if (!onStageRemote(p)) continue
    const person = personOf(m, p as never, false)
    if (person) out.push(person)
  }
  // Teachers first, then students; each by name (stable across joins)
  return out.sort((a, b) => Number(b.presenter) - Number(a.presenter) || sortByName(a, b))
}

/** Everyone on stage (teachers and students allowed up), teachers first. */
export function useStagePeople(meeting: Meeting): Person[] {
  return useSlice(meeting, 'stage', () => ({
    sources: [
      selfSource,
      myStageSource,
      {
        pick: (m) => m.participants.joined,
        // A viewer joining or leaving does not change the stage: skip it (the join wave)
        events: ['participantJoined', 'participantLeft'],
        filter: ([p]) => onStageRemote(p as Remote),
      },
      {
        pick: (m) => m.participants.joined,
        events: [
          'participantsCleared',
          'stageStatusUpdate',
          'videoUpdate',
          'audioUpdate',
          'screenShareUpdate',
        ],
      },
    ],
    read: readStage,
    equal: sameList,
  }))
}

/** Peer ids in the SDK's `active` map (whose video the SDK consumes for the grid). */
export function useActiveIds(meeting: Meeting): string[] {
  return useSlice(meeting, 'active', () => ({
    sources: [
      {
        pick: (m) => m.participants.active,
        events: [
          'participantJoined',
          'participantLeft',
          'participantsCleared',
          'participantsUpdate',
        ],
      },
    ],
    read: (m) => {
      try {
        return m.participants.active
          .toArray()
          .map((p) => p.id)
          .sort()
      } catch {
        return []
      }
    },
    equal: sameList,
    debounceMs: 100,
  }))
}

/* ---------------- class sound ---------------- */

export type RemoteAudio = { key: string; track: MediaStreamTrack }

type AudioRemote = Remote & {
  audioEnabled?: boolean
  audioTrack?: MediaStreamTrack | null
  screenShareEnabled?: boolean
  screenShareTracks?: { audio?: MediaStreamTrack | null }
}

const live = (t: MediaStreamTrack | null | undefined): t is MediaStreamTrack =>
  Boolean(t) && t!.readyState !== 'ended'

/**
 * The remote audio tracks to play: every participant whose sound the SDK receives (it consumes
 * the audio of the people on stage), mic and screen-share audio. Never your own.
 */
export function useRemoteAudio(meeting: Meeting): RemoteAudio[] {
  return useSlice(meeting, 'remote-audio', () => ({
    sources: [
      {
        pick: (m) => m.participants.joined,
        events: [
          'audioUpdate',
          'screenShareUpdate',
          'stageStatusUpdate',
          'participantJoined',
          'participantLeft',
          'participantsCleared',
        ],
        // A viewer joining or leaving has no sound: skip the join wave
        filter: ([p]) => {
          const r = p as AudioRemote | undefined
          return !r || Boolean(r.audioTrack || r.screenShareTracks?.audio || onStageRemote(r))
        },
      },
    ],
    read: (m) => {
      const out: RemoteAudio[] = []
      for (const p of remotesOf(m) as AudioRemote[]) {
        if (!p.id) continue
        if (p.audioEnabled && live(p.audioTrack))
          out.push({ key: `${p.id}:mic`, track: p.audioTrack })
        const screen = p.screenShareTracks?.audio
        if (p.screenShareEnabled && live(screen)) out.push({ key: `${p.id}:screen`, track: screen })
      }
      return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    },
    equal: (a, b) =>
      a.length === b.length && a.every((x, i) => x.key === b[i].key && x.track === b[i].track),
  }))
}

/** The speaker (audio output) picked in the Devices panel, or null for the default. */
export function useSpeakerId(meeting: Meeting): string | null {
  return useSlice(meeting, 'speaker-id', () => ({
    sources: [{ pick: (m) => m.self, events: ['deviceUpdate', 'roomJoined'] }],
    read: (m) => {
      try {
        return m.self.getCurrentDevices()?.speaker?.deviceId || null
      } catch {
        return null
      }
    },
  }))
}

/* ---------------- head count ---------------- */

type Count = { total: number; students: number }
const isHiddenRemote = (p: { flags?: Record<string, unknown> }) =>
  Boolean(p.flags?.recorder || p.flags?.hiddenParticipant || p.flags?.hidden_participant)

/** People in the class (you included) and how many are students. Debounced. */
export function useParticipantCount(meeting: Meeting): Count {
  return useSlice(meeting, 'count', () => ({
    sources: [
      {
        pick: (m) => m.participants.joined,
        events: ['participantJoined', 'participantLeft', 'participantsCleared'],
      },
    ],
    read: (m) => {
      let total = 1
      let students = isPresenterPreset(m.self.presetName) ? 0 : 1
      for (const p of remotesOf(m)) {
        if (isHiddenRemote(p as never)) continue
        total++
        if (!isPresenterPreset(p.presetName)) students++
      }
      return { total, students }
    },
    equal: sameShallow,
    debounceMs: 250,
  }))
}

/* ---------------- roster (People panel) ---------------- */

const readRoster = (m: Meeting): Person[] => {
  const out: Person[] = [readSelf(m)]
  for (const p of remotesOf(m)) {
    const person = personOf(m, p as never, false)
    if (person) out.push(person)
  }
  return out.sort(sortByName)
}

const EMPTY_PEOPLE: Person[] = []

/**
 * Everyone in the class, sorted by name. Subscribed only while `enabled` (the People panel is
 * open); debounced so a join wave of 300 students costs a few renders, not 300.
 */
export function useRoster(meeting: Meeting, enabled = true): Person[] {
  return useSlice(
    meeting,
    'roster',
    () => ({
      sources: [
        selfSource,
        myStageSource,
        {
          pick: (m) => m.participants.joined,
          events: [
            'participantJoined',
            'participantLeft',
            'participantsCleared',
            'participantsUpdate',
            'stageStatusUpdate',
            'audioUpdate',
            'videoUpdate',
          ],
        },
      ],
      read: readRoster,
      equal: sameList,
      debounceMs: 250,
    }),
    enabled,
    EMPTY_PEOPLE,
  )
}

/** Teachers' peer ids (for targeted broadcasts). Read on demand, no subscription. */
export const presenterPeerIds = (m: Meeting) => presenterIds(remotesOf(m))

/* ---------------- hands ---------------- */

export type HandRequest = { userId: string; peerId: string; displayName: string }
const EMPTY_HANDS: HandRequest[] = []

/** Raised hands (presenters only; others get an empty list without subscribing). */
export function useHands(meeting: Meeting, enabled = true): HandRequest[] {
  return useSlice(
    meeting,
    'hands',
    () => ({
      sources: [
        {
          pick: (m) => m.stage,
          events: [
            'stageAccessRequestUpdate',
            'newStageRequest',
            'stageRequestApproved',
            'stageRequestRejected',
          ],
        },
        {
          pick: (m) => m.participants.joined,
          events: ['stageStatusUpdate', 'participantLeft'],
          filter: ([p]) => String((p as Remote | undefined)?.stageStatus) !== 'ON_STAGE',
        },
      ],
      read: (m) => {
        try {
          const list = (m.stage.getAccessRequests()?.stageRequests ?? []) as HandRequest[]
          return list.map((r) => ({
            userId: r.userId,
            peerId: r.peerId,
            displayName: r.displayName,
          }))
        } catch {
          return EMPTY_HANDS
        }
      },
      equal: (a, b) =>
        a.length === b.length &&
        a.every(
          (r, i) =>
            r.userId === b[i].userId &&
            r.peerId === b[i].peerId &&
            r.displayName === b[i].displayName,
        ),
    }),
    enabled,
    EMPTY_HANDS,
  )
}

/* ---------------- waiting room ---------------- */

export type WaitingPerson = {
  peerId: string
  /** RealtimeKit participant id */
  userId: string
  /** Our app's user id (custom participant id), when known */
  appUserId: string | null
  name: string
}
const EMPTY_WAITING: WaitingPerson[] = []

type WaitlistedRemote = {
  id: string
  userId: string
  name?: string
  displayName?: string
  customParticipantId?: string
}

/** Students waiting to be let in (presenters only; others get an empty list). By name. */
export function useWaitlisted(meeting: Meeting, enabled = true): WaitingPerson[] {
  return useSlice(
    meeting,
    'waitlisted',
    () => ({
      sources: [
        {
          pick: (m) => m.participants.waitlisted,
          events: ['participantJoined', 'participantLeft', 'participantsCleared'],
        },
      ],
      read: (m) => {
        let list: WaitlistedRemote[] = []
        try {
          list = m.participants.waitlisted.toArray() as unknown as WaitlistedRemote[]
        } catch {
          return EMPTY_WAITING
        }
        if (!list.length) return EMPTY_WAITING
        return list
          .map((p) => ({
            peerId: p.id,
            userId: p.userId,
            appUserId: p.customParticipantId ? String(p.customParticipantId) : null,
            name: p.name || p.displayName || 'Student',
          }))
          .sort((a, b) => a.name.localeCompare(b.name) || a.peerId.localeCompare(b.peerId))
      },
      equal: (a, b) =>
        a.length === b.length &&
        a.every((p, i) => p.peerId === b[i].peerId && p.name === b[i].name),
      // A wave of students arriving at the start of class: a few renders, not one each
      debounceMs: 200,
    }),
    enabled,
    EMPTY_WAITING,
  )
}

/* ---------------- chat ---------------- */

export type ChatMessage = {
  id: string
  type: string
  link?: string
  name?: string
  displayName?: string
  userId?: string
  message?: string
  time?: Date | string
}

/** Only this many messages are rendered (the SDK keeps the full history). */
export const CHAT_RENDER_LIMIT = 200

const chatList = (m: Meeting) =>
  ((m.chat?.messages ?? []) as unknown as ChatMessage[]) || ([] as ChatMessage[])

const chatSource: Source = { pick: (m) => m.chat, events: ['chatUpdate'] }

/** The last 200 chat messages. Updates only on chatUpdate. */
export function useChat(meeting: Meeting): ChatMessage[] {
  return useSlice(meeting, 'chat', () => ({
    sources: [chatSource],
    read: (m) => chatList(m).slice(-CHAT_RENDER_LIMIT),
    equal: sameList,
  }))
}

/** Unread chat: messages that arrived while the chat was closed. */
const chatSeen = new WeakMap<object, { open: boolean; seen: number }>()
const seenState = (m: Meeting) => {
  let s = chatSeen.get(m)
  if (!s) chatSeen.set(m, (s = { open: false, seen: chatList(m).length }))
  return s
}

const unreadSpec = (): SliceSpec<number> => ({
  sources: [chatSource],
  read: (m) => {
    const s = seenState(m)
    const n = chatList(m).length
    if (s.open) s.seen = n
    return Math.max(0, n - s.seen)
  },
})

export function useChatUnread(meeting: Meeting): number {
  return useSlice(meeting, 'chat-unread', unreadSpec)
}

/** Tell the unread counter whether the chat is open (open = everything is seen). */
export function useChatOpen(meeting: Meeting, open: boolean) {
  useEffect(() => {
    const s = seenState(meeting)
    s.open = open
    if (open) s.seen = chatList(meeting).length
    getSlice(meeting, 'chat-unread', unreadSpec).invalidate()
  }, [meeting, open])
}

/* ---------------- recording, connection, network ---------------- */

export function useRecording(meeting: Meeting): string {
  return useSlice(meeting, 'recording', () => ({
    sources: [{ pick: (m) => m.recording, events: ['recordingUpdate'] }],
    read: (m) => String(m.recording?.recordingState ?? 'IDLE'),
  }))
}

/** 'connected' | 'reconnecting' | 'disconnected' | 'failed' ... */
export function useConnection(meeting: Meeting): string {
  return useSlice(meeting, 'connection', () => ({
    sources: [{ pick: (m) => m.meta, events: ['socketConnectionUpdate', 'mediaConnectionUpdate'] }],
    read: (m) => String(m.meta?.socketState?.state ?? 'connected'),
  }))
}

/**
 * Your own upload quality, 0-10 (RealtimeKit producer score), or null before the first report.
 * The lowest of your audio/video scores; video weighs most for a class.
 */
const scores = new WeakMap<object, Map<string, number>>()
export function useNetworkScore(meeting: Meeting): number | null {
  return useSlice(meeting, 'net', () => ({
    sources: [
      {
        pick: (m) => m.self,
        events: ['mediaScoreUpdate'],
        filter: ([payload], m) => {
          const p = payload as { kind?: string; isScreenshare?: boolean; score?: number }
          if (typeof p?.score !== 'number') return false
          let map = scores.get(m)
          if (!map) scores.set(m, (map = new Map()))
          const key = `${p.kind}${p.isScreenshare ? ':screen' : ''}`
          // Whole points only: the indicator changes on real swings, not on every report
          const v = Math.round(p.score)
          if (map.get(key) === v) return false
          map.set(key, v)
          return true
        },
      },
      // Turning a track off drops its score
      { pick: (m) => m.self, events: ['audioUpdate', 'videoUpdate'] },
    ],
    read: (m) => {
      const map = scores.get(m)
      if (!map) return null
      const live: number[] = []
      if (m.self.audioEnabled && map.has('audio')) live.push(map.get('audio')!)
      if (m.self.videoEnabled && map.has('video')) live.push(map.get('video')!)
      return live.length ? Math.min(...live) : null
    },
  }))
}

/* ---------------- whiteboard ---------------- */

export type BoardState = {
  plugin: {
    active: boolean
    activate: () => Promise<unknown>
    deactivate: () => Promise<unknown>
  } | null
  active: boolean
  element: HTMLElement | null
  /** Peer id of whoever opened the board ('' when unknown) */
  enabledBy: string
}
const NO_BOARD: BoardState = { plugin: null, active: false, element: null, enabledBy: '' }

export function useBoard(meeting: Meeting, enabled = true): BoardState {
  return useSlice(
    meeting,
    'board',
    () => ({
      sources: [
        { pick: (m) => m.plugins?.all, events: ['stateUpdate', 'pluginAdded', 'pluginDeleted'] },
        { pick: (m) => m.plugins?.active, events: ['pluginAdded', 'pluginDeleted'] },
      ],
      read: (m) => {
        const p = m.plugins?.all
          ?.toArray()
          .find((x) => x.id === WHITEBOARD_PLUGIN_ID || x.id.endsWith(`:${WHITEBOARD_PLUGIN_ID}`))
        if (!p) return NO_BOARD
        return {
          plugin: p as unknown as BoardState['plugin'],
          active: Boolean(p.active),
          element: ((p as { component?: unknown }).component as HTMLElement | undefined) ?? null,
          enabledBy: String((p as { enabledBy?: unknown }).enabledBy ?? ''),
        }
      },
      equal: sameShallow,
    }),
    enabled,
    NO_BOARD,
  )
}

/* ---------------- active speaker ---------------- */

/** How long the speaking ring stays after the last activeSpeaker event. */
const SPEAKER_DECAY_MS = 1500

class SpeakerStore {
  speaker: string | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Set<() => void>()
  private off: (() => void) | null = null
  constructor(private meeting: Meeting) {}
  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    if (this.listeners.size === 1) {
      const target = this.meeting.participants as unknown as EmitterLike
      const fn: Listener = (payload) => {
        const peerId = (payload as { peerId?: string } | undefined)?.peerId ?? null
        if (this.timer) clearTimeout(this.timer)
        this.timer = setTimeout(() => this.set(null), SPEAKER_DECAY_MS)
        this.set(peerId)
      }
      target.on('activeSpeaker', fn)
      this.off = () => target.off('activeSpeaker', fn)
    }
    return () => {
      this.listeners.delete(cb)
      if (!this.listeners.size) {
        this.off?.()
        this.off = null
        if (this.timer) clearTimeout(this.timer)
        this.timer = null
      }
    }
  }
  private set(id: string | null) {
    if (id === this.speaker) return
    this.speaker = id
    this.listeners.forEach((l) => l())
  }
}
const speakers = new WeakMap<object, SpeakerStore>()
const speakerStore = (m: Meeting) => {
  let s = speakers.get(m)
  if (!s) speakers.set(m, (s = new SpeakerStore(m)))
  return s
}

/** True while this peer is the active speaker (clears ~1.5 s after they stop). */
export function useIsSpeaking(meeting: Meeting, peerId: string): boolean {
  const s = speakerStore(meeting)
  const get = useCallback(() => s.speaker === peerId, [s, peerId])
  return useSyncExternalStore(s.subscribe, get, get)
}

/** The current active speaker's peer id, or null (decays after ~1.5 s of silence). */
export function useActiveSpeaker(meeting: Meeting): string | null {
  const s = speakerStore(meeting)
  const get = useCallback(() => s.speaker, [s])
  return useSyncExternalStore(s.subscribe, get, get)
}

/* ---------------- small helpers ---------------- */

/** Subscribe to one event of an SDK emitter for the life of the component. */
export function useMeetingEvent(
  target: unknown,
  event: string,
  handler: (...args: never[]) => void,
): void {
  useEffect(() => {
    const t = target as EmitterLike | null | undefined
    if (!t || typeof t.on !== 'function') return
    const fn = handler as unknown as Listener
    t.on(event, fn)
    return () => {
      t.off(event, fn)
    }
  }, [target, event, handler])
}

/** True when the viewport is phone-sized (the stage shows fewer tiles). */
export function useMediaQuery(query: string): boolean {
  const mq = useMemo(
    () => (typeof window === 'undefined' ? null : window.matchMedia(query)),
    [query],
  )
  const [match, setMatch] = useState(() => Boolean(mq?.matches))
  useEffect(() => {
    if (!mq) return
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [mq])
  return match
}
