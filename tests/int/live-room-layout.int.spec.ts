import fs from 'fs'
import path from 'path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { RoomControls, type RoomControlsProps } from '@/components/LiveRoom/Controls'
import { createMockMeeting } from '@/components/LiveRoom/mockMeeting'
import { phaseForError } from '@/components/LiveRoom/phases'
import { panelsFor } from '@/components/LiveRoom/Room/panels'
import { RoomScreen } from '@/components/LiveRoom/RoomScreen'
import { PanelBadge } from '@/components/LiveRoom/Room/PanelBadge'
import { WaitingList } from '@/components/LiveRoom/People/WaitingList'
import type { Admission } from '@/components/LiveRoom/useAdmission'
import { admissionKey, readList } from '@/components/LiveRoom/useAdmittedSet'
import type { Meeting } from '@/components/LiveRoom/useMeeting'
import { MeetingProvider } from '@/components/LiveRoom/useMeeting'
import { ApiError } from '@/lib/actionResult'

// The live room layout: laptop stage + floating bar + icon rail, phone stage + tabs + bottom
// bar, all in Tailwind (the old global room CSS is gone).
const src = path.resolve(__dirname, '../../src')
const liveRoom = path.join(src, 'components/LiveRoom')

const filesUnder = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    return d.isDirectory() ? filesUnder(p) : /\.tsx?$/.test(d.name) ? [p] : []
  })

const noop = (): void => undefined
const controlProps = (
  presenter: boolean,
  extra: Partial<RoomControlsProps> = {},
): RoomControlsProps => ({
  presenter,
  audio: presenter,
  video: presenter,
  screen: false,
  canMic: presenter,
  canCam: presenter,
  hasBoard: true,
  boardActive: false,
  myStage: 'OFF_STAGE',
  busy: null,
  onToggleMic: noop,
  onToggleCam: noop,
  onToggleScreen: noop,
  onToggleBoard: noop,
  onToggleRecording: noop,
  onRaiseHand: noop,
  onLowerHand: noop,
  onLeaveStage: noop,
  onLeave: noop,
  onEnd: noop,
  ...extra,
})

/** The accessible names of the bar's buttons. */
const buttonsOf = (props: RoomControlsProps, variant: 'floating' | 'phone') => {
  const meeting = createMockMeeting(
    props.presenter ? 'presenter' : 'viewer',
    { id: 1, name: 'Test' },
    { hostId: 1, stageImage: null },
    {},
  ) as unknown as Meeting
  const html = renderToStaticMarkup(
    createElement(
      MeetingProvider,
      { value: meeting },
      createElement(RoomControls, { ...props, variant }),
    ),
  )
  return [...html.matchAll(/aria-label="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((n) => n !== 'Class controls')
}

describe('live room layout', () => {
  it('has no old global room CSS left', () => {
    expect(fs.existsSync(path.join(src, 'app/(frontend)/styles/live.css'))).toBe(false)
    const entry = fs.readFileSync(path.join(src, 'app/(frontend)/styles.css'), 'utf8')
    expect(entry).not.toContain('live.css')
    const old =
      /className=["'`][^"'`]*\b(room-[a-z]|rtile|stage-[a-z]|people-[a-z]|chat-[a-z]|lobby-|btn btn)/
    const bad = filesUnder(liveRoom).filter((f) => old.test(fs.readFileSync(f, 'utf8')))
    expect(bad.map((f) => path.relative(src, f))).toEqual([])
  })

  it('keeps every room file small (about 200 lines), apart from the SDK glue and the mock', () => {
    const allowed = [
      'useMeeting.ts',
      'mockMeeting.ts',
      'joinFlow.ts',
      'media.ts',
    ]
    const big = filesUnder(liveRoom)
      .filter((f) => !allowed.includes(path.basename(f)))
      .filter((f) => fs.readFileSync(f, 'utf8').split('\n').length > 230)
    expect(big.map((f) => path.relative(src, f))).toEqual([])
  })

  it('gives teachers Chat, People, Hands and Devices; students Notes and no Hands; no Chat when it is off', () => {
    expect(panelsFor({ presenter: true, chat: true })).toEqual([
      'chat',
      'people',
      'hands',
      'devices',
    ])
    expect(panelsFor({ presenter: false, chat: true })).toEqual([
      'chat',
      'people',
      'notes',
      'devices',
    ])
    expect(panelsFor({ presenter: false, chat: false })).toEqual(['people', 'notes', 'devices'])
  })

  it('gives a watching student only raise hand and leave, with no camera button', () => {
    for (const variant of ['floating', 'phone'] as const) {
      expect(buttonsOf(controlProps(false), variant)).toEqual(['Raise hand', 'Leave class'])
    }
  })

  it('gives a student the mic once the teacher allows it, and Leave stage on stage', () => {
    const names = buttonsOf(
      controlProps(false, { canMic: true, audio: false, myStage: 'ON_STAGE' }),
      'phone',
    )
    expect(names).toEqual(['Turn on microphone', 'Leave stage', 'Leave class'])
  })

  it('gives the teacher mic, camera, whiteboard, record, leave and end class', () => {
    const names = buttonsOf(controlProps(true), 'phone')
    expect(names).toEqual([
      'Turn off microphone',
      'Turn off camera',
      'Open whiteboard',
      'Record',
      'Leave class',
      'End class for everyone',
    ])
  })

  it('shows Share screen where the browser can share (not on phones)', () => {
    const nav = globalThis.navigator as unknown as { mediaDevices?: unknown }
    const before = Object.getOwnPropertyDescriptor(nav, 'mediaDevices')
    Object.defineProperty(nav, 'mediaDevices', {
      value: { getDisplayMedia: noop },
      configurable: true,
    })
    try {
      expect(buttonsOf(controlProps(true), 'floating')).toContain('Share screen')
    } finally {
      if (before) Object.defineProperty(nav, 'mediaDevices', before)
      else delete nav.mediaDevices
    }
    expect(buttonsOf(controlProps(true), 'floating')).not.toContain('Share screen')
  })

  it('names toggles by what a press does, without aria-pressed saying it again', () => {
    const meeting = createMockMeeting(
      'presenter',
      { id: 1, name: 'Test' },
      { hostId: 1, stageImage: null },
      {},
    ) as unknown as Meeting
    for (const variant of ['floating', 'phone'] as const) {
      const html = renderToStaticMarkup(
        createElement(
          MeetingProvider,
          { value: meeting },
          createElement(RoomControls, { ...controlProps(true), variant }),
        ),
      )
      expect(html).not.toContain('aria-pressed')
    }
  })

  it('reads panel badges as words ("3 waiting to join"), not a bare number', () => {
    const html = renderToStaticMarkup(
      createElement(PanelBadge, {
        id: 'people',
        open: false,
        presenter: true,
        waiting: 3,
        placement: 'corner',
      }),
    )
    expect(html).toContain('<span aria-hidden="true">3</span>')
    expect(html).toContain('3 waiting to join,')
  })

  it('shows the whole name of a student waiting to join, with Admit and Deny below it', () => {
    const name = 'Zara Khan Abdul Rehman Siddiqui'
    const admission: Admission = {
      waiting: [{ peerId: 'p1', userId: 'u1', appUserId: null, name }],
      admit: noop,
      admitAll: noop,
      deny: noop,
      forget: noop,
      busy: null,
    }
    const html = renderToStaticMarkup(createElement(WaitingList, { admission }))
    expect(html).toContain(`>${name}</span>`)
    expect(html).not.toMatch(/truncate[^"]*">Zara/)
    expect(html).toContain(`aria-label="Admit ${name}"`)
  })

  it('keys admitted students by app user id, else the RealtimeKit one', () => {
    expect(admissionKey({ appUserId: 7, userId: 'rtk-1' })).toBe('app:7')
    expect(admissionKey({ appUserId: null, userId: 'rtk-1' })).toBe('rtk:rtk-1')
    expect(readList('["a",1,"b"]')).toEqual(['a', 'b'])
    expect(readList('not json')).toEqual([])
  })

  it('maps join errors to the right screen', () => {
    expect(phaseForError(new ApiError('x', 403, {}, 'removed'), false)).toMatchObject({
      kind: 'blocked',
      heading: 'You were removed from this class',
    })
    expect(phaseForError(new ApiError('x', 503, {}, 'realtime_busy'), false)).toMatchObject({
      kind: 'error',
    })
    expect(phaseForError(new ApiError('x', 409, {}, 'ended'), true)).toEqual({
      kind: 'out',
      reason: 'ended',
    })
    expect(phaseForError(new Error('Boom'), true)).toEqual({ kind: 'error', message: 'Boom' })
  })

  it('renders the room screen on the server with the class title', () => {
    const html = renderToStaticMarkup(
      RoomScreen({ classTitle: 'Algebra', children: createElement('h1', null, 'Hi') }),
    )
    expect(html).toContain('Algebra')
    expect(html).toContain('href="/dashboard"')
    expect(html).toContain('<h1>Hi</h1>')
  })
})
