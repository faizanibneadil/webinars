import { EventEmitter } from 'node:events'

import { describe, expect, it, vi } from 'vitest'

import { SCREENSHARE_CONSTRAINTS, isAutoplayBlock, tuneSenders } from '@/components/LiveRoom/media'
import { warnIfNotRecording } from '@/components/LiveRoom/Room/warnIfNotRecording'
import type { Meeting } from '@/components/LiveRoom/useMeeting'

type Enc = Record<string, unknown>

/** A fake RTCRtpSender: getParameters returns a copy, setParameters stores it (and counts). */
const sender = (encodings: Enc[], opts: { rejectDegradation?: boolean } = {}) => {
  let params: { encodings: Enc[]; degradationPreference?: string } = {
    encodings: encodings.map((e) => ({ ...e })),
  }
  const s = {
    sets: 0,
    get params() {
      return params
    },
    getParameters: () => ({
      ...params,
      encodings: params.encodings.map((e) => ({ ...e })),
    }),
    setParameters: async (p: typeof params) => {
      if (opts.rejectDegradation && p.degradationPreference) throw new Error('InvalidModification')
      s.sets++
      params = { ...p, encodings: p.encodings.map((e) => ({ ...e })) }
    },
  }
  return s
}

const meetingWith = (producers: unknown[]) => ({ self: { producers } }) as unknown as Meeting

describe('live room media', () => {
  it('mic gets top priority; a shared screen keeps resolution, hint "detail", high share', async () => {
    const mic = sender([{}])
    const screen = sender([{}])
    const cam = sender([{ rid: 'f' }, { rid: 'h' }, { rid: 'q' }])
    const screenTrack = { contentHint: '' }
    const m = meetingWith([
      { kind: 'audio', appData: {}, rtpSender: mic },
      { kind: 'video', appData: { screenShare: true }, rtpSender: screen, track: screenTrack },
      { kind: 'video', appData: {}, rtpSender: cam },
    ])
    await tuneSenders(m)
    expect(mic.params.encodings[0]).toMatchObject({ priority: 'high', networkPriority: 'high' })
    expect(screen.params.degradationPreference).toBe('maintain-resolution')
    expect(screen.params.encodings[0]).toMatchObject({ priority: 'high', maxBitrate: 2_500_000 })
    expect(screenTrack.contentHint).toBe('detail')
    // The camera gives way while the screen is shared (every simulcast layer stays active)
    expect(cam.params.encodings).toHaveLength(3)
    for (const e of cam.params.encodings) expect(e).toMatchObject({ priority: 'very-low' })
    expect(cam.params.encodings.every((e) => e.active !== false)).toBe(true)

    // Idempotent: nothing changes on a second run
    const before = mic.sets + screen.sets + cam.sets
    await tuneSenders(m)
    expect(mic.sets + screen.sets + cam.sets).toBe(before)

    // Screen share stops: the camera goes back to the normal share
    await tuneSenders(meetingWith([{ kind: 'video', appData: {}, rtpSender: cam }]))
    for (const e of cam.params.encodings) expect(e).toMatchObject({ priority: 'low' })
  })

  it('a browser that rejects degradationPreference still gets the encodings', async () => {
    const screen = sender([{}], { rejectDegradation: true })
    await tuneSenders(
      meetingWith([{ kind: 'video', appData: { screenShare: true }, rtpSender: screen }]),
    )
    expect(screen.params.encodings[0]).toMatchObject({ priority: 'high', maxBitrate: 2_500_000 })
  })

  it('closed producers, missing senders and a failing SDK are ignored', async () => {
    const closed = sender([{}])
    await tuneSenders(
      meetingWith([{ kind: 'audio', closed: true, rtpSender: closed }, { kind: 'audio' }]),
    )
    expect(closed.sets).toBe(0)
    const broken = {
      self: {
        get producers() {
          throw new Error('not joined')
        },
      },
    } as unknown as Meeting
    await expect(tuneSenders(broken)).resolves.toBeUndefined()
  })

  it('screen capture asks for full HD at 10 fps; only NotAllowedError counts as blocked sound', () => {
    expect(SCREENSHARE_CONSTRAINTS.width.max).toBe(1920)
    expect(SCREENSHARE_CONSTRAINTS.frameRate.ideal).toBe(10)
    expect(isAutoplayBlock({ name: 'NotAllowedError' })).toBe(true)
    expect(isAutoplayBlock({ name: 'AbortError' })).toBe(false)
    expect(isAutoplayBlock(null)).toBe(false)
  })

  it('Record: warns the teacher when filming never begins, and only then', () => {
    vi.useFakeTimers()
    const recording = Object.assign(new EventEmitter(), { recordingState: 'IDLE' })
    const toast = vi.fn()
    warnIfNotRecording({ recording } as unknown as Meeting, toast)
    recording.emit('recordingUpdate', 'RECORDING')
    vi.advanceTimersByTime(5 * 60_000)
    expect(toast).not.toHaveBeenCalled()

    warnIfNotRecording({ recording } as unknown as Meeting, toast)
    vi.advanceTimersByTime(5 * 60_000)
    expect(toast).toHaveBeenCalledOnce()
    expect(recording.listenerCount('recordingUpdate')).toBe(0)
    vi.useRealTimers()
  })
})
