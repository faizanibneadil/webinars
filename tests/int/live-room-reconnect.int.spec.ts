// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { EventEmitter } from 'node:events'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stepOnStage } from '@/components/LiveRoom/joinFlow'
import { connectionsOf, onePerPerson, personOf } from '@/components/LiveRoom/people'
import type { RoomClass } from '@/components/LiveRoom/types'
import { waitingOnce } from '@/components/LiveRoom/useAdmittedSet'
import { useLiveRoomPhase } from '@/components/LiveRoom/useLiveRoomPhase'
import {
  type Meeting,
  MeetingProvider,
  useConnection,
  useParticipantCount,
  useRoster,
} from '@/components/LiveRoom/useMeeting'
import { useRoomEvents } from '@/components/LiveRoom/useRoomEvents'

/** A RealtimeKit client that is in the room as soon as it joins, and counts its leaves. */
const makeClient = (joinFails = false) => {
  const self = Object.assign(new EventEmitter(), {
    roomJoined: false,
    roomState: 'init',
    audioEnabled: false,
    videoEnabled: false,
  })
  const client = {
    self,
    participants: new EventEmitter(),
    meta: Object.assign(new EventEmitter(), { socketState: { state: 'connected' } }),
    stage: Object.assign(new EventEmitter(), { status: 'OFF_STAGE', join: vi.fn(async () => {}) }),
    recording: new EventEmitter(),
    join: vi.fn(async () => {
      if (joinFails) throw new Error('Check the network and try again.')
      self.roomJoined = true
      self.roomState = 'joined'
    }),
    leave: vi.fn(async () => {
      self.emit('roomLeft', { state: 'left' })
    }),
  }
  return client
}

// jsdom has no media playback
window.HTMLMediaElement.prototype.play = async () => undefined

const clients: ReturnType<typeof makeClient>[] = []
const failNext = { join: false }
vi.mock('@cloudflare/realtimekit', () => ({
  default: {
    init: async () => {
      const c = makeClient(failNext.join)
      clients.push(c)
      return c
    },
  },
}))
vi.mock('@/providers/ServerActions', () => {
  const live = { join: async () => ({ ok: true, data: { authToken: 't', role: 'viewer' } }) }
  return { useServerActions: () => ({ live }) }
})

const room = { id: 1, status: 'live' } as unknown as RoomClass
const me = { id: 5, name: 'Ali' }
const noop = (): void => undefined

/** The join flow with the room's own event handling on top, as in the real page. */
const openClass = () =>
  renderHook(() => {
    const live = useLiveRoomPhase({ room, role: 'viewer', me, mock: false })
    const meeting = live.phase.kind === 'room' ? live.phase.meeting : null
    useRoomEvents({
      meeting: meeting ?? (makeIdle as unknown as Meeting),
      presenter: false,
      onExit: live.onExit,
      toast: noop,
      endedRef,
      setNeedsSound: noop,
    })
    return live
  })
const makeIdle = makeClient()
const endedRef = { current: false }

const enter = async () => {
  const view = openClass()
  await act(async () => view.result.current.connect())
  await waitFor(() => expect(view.result.current.phase.kind).toBe('room'))
  return view
}

describe('live room reconnect: one person, one connection', () => {
  beforeEach(() => {
    clients.length = 0
    failNext.join = false
  })
  afterEach(() => void vi.useRealTimers())

  const drop = (c: ReturnType<typeof makeClient>) =>
    act(() => {
      c.self.roomState = 'disconnected'
      c.self.emit('roomLeft', { state: 'disconnected' })
    })
  const socket = (c: ReturnType<typeof makeClient>, state: string) =>
    act(() => {
      c.meta.socketState = { state }
      c.meta.emit('socketConnectionUpdate', { state })
    })
  const after = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  it.each(['room', 'admission'])(
    'joins again when the internet is back but the SDK could not re-enter (%s)',
    async (where) => {
      const { result } = await enter()
      const [old] = clients
      if (where === 'admission') {
        old.self.roomState = 'waitlisted'
        act(() => void old.self.emit('waitlisted'))
      }
      expect(result.current.phase.kind).toBe(where)
      vi.useFakeTimers()
      drop(old)
      socket(old, 'reconnecting')
      await after(60_000)
      // Still offline: the SDK keeps trying, nothing to do here
      expect(result.current.phase.kind).toBe(where)
      socket(old, 'connected')
      await after(29_000)
      expect(result.current.phase.kind).toBe(where)
      await after(1_000)
      expect(old.leave).toHaveBeenCalledTimes(1)
      expect(result.current.phase.kind).toBe('rejoining')
      await after(2_000)
      expect(result.current.phase.kind).toBe('room')
      expect(clients).toHaveLength(2)
    },
  )

  it('does not join again when the SDK gets back in on its own', async () => {
    const { result } = await enter()
    const [c] = clients
    vi.useFakeTimers()
    drop(c)
    await after(20_000)
    act(() => {
      c.self.roomState = 'joined'
      c.self.emit('roomJoined', { reconnected: true })
    })
    await after(60_000)
    expect(result.current.phase.kind).toBe('room')
    expect(clients).toHaveLength(1)
  })

  it('says "reconnecting" until the room itself is back, not only the socket', () => {
    const c = makeClient()
    const { result } = renderHook(() => useConnection(c as unknown as Meeting))
    drop(c)
    expect(result.current).toBe('reconnecting')
    act(() => {
      c.self.roomState = 'joined'
      c.self.emit('roomJoined', { reconnected: true })
    })
    expect(result.current).toBe('connected')
  })

  it('does not enter the class when the page was closed while joining', async () => {
    const { result, unmount } = openClass()
    await act(async () => {
      result.current.connect()
      unmount()
    })
    await waitFor(() => expect(clients.length).toBeGreaterThan(0))
    await waitFor(() => clients.forEach((c) => expect(c.leave).toHaveBeenCalled()))
    clients.forEach((c) => expect(c.join).not.toHaveBeenCalled())
  })

  it('a teacher off the stage asks for access first, as the SDK demands', async () => {
    const stage = {
      status: 'OFF_STAGE',
      requestAccess: async (): Promise<void> => {
        stage.status = 'ACCEPTED_TO_JOIN_STAGE'
      },
      join: async () => {
        if (stage.status !== 'ACCEPTED_TO_JOIN_STAGE') throw new Error('ERR2006')
        stage.status = 'ON_STAGE'
      },
    }
    await stepOnStage({ stage } as unknown as Meeting)
    expect(stage.status).toBe('ON_STAGE')
  })

  it('a dropped connection stays in the room: the SDK reconnects, no second client joins', async () => {
    const { result } = await enter()
    expect(clients).toHaveLength(1)
    for (let i = 0; i < 5; i++) {
      act(() => void clients[0].self.emit('roomLeft', { state: 'disconnected' }))
      act(() => void clients[0].self.emit('roomJoined', { reconnected: true }))
    }
    expect(result.current.phase.kind).toBe('room')
    expect(clients).toHaveLength(1)
  })

  it('leaves the old client before joining again once the SDK gives up', async () => {
    const { result } = await enter()
    act(() => void clients[0].self.emit('roomLeft', { state: 'failed' }))
    expect(clients[0].leave).toHaveBeenCalledTimes(1)
    // The old client's own "left" does not end the rejoin
    expect(result.current.phase.kind).toBe('rejoining')
    await waitFor(() => expect(result.current.phase.kind).toBe('room'), { timeout: 4000 })
    expect(clients).toHaveLength(2)
    expect(clients[1].leave).not.toHaveBeenCalled()
  })

  it('leaves a client whose join failed', async () => {
    failNext.join = true
    const { result } = openClass()
    await act(async () => result.current.connect())
    await waitFor(() => expect(result.current.phase.kind).toBe('error'))
    expect(clients.at(-1)!.leave).toHaveBeenCalledTimes(1)
  })

  it('shows the waiting screen when a reconnect lands in the waiting room, then the room', async () => {
    const { result } = await enter()
    const { self } = clients[0]
    self.roomState = 'waitlisted'
    act(() => void self.emit('waitlisted'))
    expect(result.current.phase.kind).toBe('admission')
    self.roomState = 'joined'
    act(() => void self.emit('roomJoined', { reconnected: false }))
    expect(result.current.phase.kind).toBe('room')
    expect(clients).toHaveLength(1)
  })
})

describe('People tab: every person once', () => {
  const peer = (id: string, app: string, more = {}) => ({
    id,
    userId: `rtk-${app}`,
    customParticipantId: app,
    name: `Student ${app}`,
    presetName: 'webinar_viewer',
    stageStatus: 'OFF_STAGE',
    ...more,
  })
  const self = { ...peer('me', '1'), name: 'Teacher', presetName: 'webinar_presenter' }

  it('lists and counts five connections of one student as one', () => {
    const peers = [
      ...[1, 2, 3, 4, 5].map((n) => peer(`ali-${n}`, '7')),
      peer('sana', '8'),
      peer('me-too', '1'),
    ]
    const meeting = {
      self: Object.assign(new EventEmitter(), self),
      stage: new EventEmitter(),
      participants: { joined: Object.assign(new EventEmitter(), { toArray: () => peers }) },
    } as unknown as Meeting
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(MeetingProvider, { value: meeting }, children)
    const { result } = renderHook(
      () => ({ people: useRoster(meeting), count: useParticipantCount(meeting) }),
      { wrapper },
    )
    expect(result.current.people.map((p) => p.name)).toEqual(['Student 7', 'Student 8', 'Teacher'])
    expect(result.current.count).toEqual({ total: 3, students: 2 })
  })

  it('keeps the connection on stage or with a raised hand, else the newest; skips the recorder', () => {
    const kept = (...peers: ReturnType<typeof peer>[]) => onePerPerson(self, peers).map((p) => p.id)
    expect(kept(peer('old', '7'), peer('new', '7'))).toEqual(['new'])
    expect(kept(peer('stage', '7', { stageStatus: 'ON_STAGE' }), peer('new', '7'))).toEqual(['stage'])
    expect(
      kept(peer('hand', '7', { stageStatus: 'REQUESTED_TO_JOIN_STAGE' }), peer('new', '7')),
    ).toEqual(['hand'])
    expect(kept(peer('rec', '9', { flags: { recorder: true } }))).toEqual([])
  })

  it('shows the device with its mic on, and finds every device of that student to mute or remove', () => {
    const on = { stageStatus: 'ON_STAGE' }
    const peers = [
      peer('phone', '7', { ...on, audioEnabled: true }),
      peer('laptop', '7', { ...on, audioEnabled: false }),
      peer('sana', '8'),
    ]
    const meeting = { participants: { joined: { toArray: () => peers } } } as unknown as Meeting
    const [shown] = onePerPerson(self, peers)
    expect(shown.id).toBe('phone')
    const ali = personOf(meeting, shown as never, false)!
    expect(connectionsOf(meeting, ali).map((c) => c.id)).toEqual(['phone', 'laptop'])
  })

  it('lists a student waiting on two devices once', () => {
    const waiting = (peerId: string, appUserId: string) => ({
      peerId,
      userId: `rtk-${appUserId}`,
      appUserId,
      name: 'Ali',
    })
    const list = [waiting('a', '7'), waiting('b', '7'), waiting('c', '8')]
    expect(waitingOnce(list).map((p) => p.peerId)).toEqual(['b', 'c'])
  })
})
