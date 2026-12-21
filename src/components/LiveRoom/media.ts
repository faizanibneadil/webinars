'use client'

// Media helpers for the live room: playing the class sound, and tuning what you send.
//
// Sound: the RealtimeKit Web Core SDK only plays remote audio itself when the client is
// initialised with modules.experimentalAudioPlayback; without the UI kit (we have a custom UI)
// nothing plays the audio it receives. The room plays it with one <audio> element per remote
// track (RoomAudio.tsx). Browsers block sound that starts without a user gesture, so the Join
// click "unlocks" sound here, and the room shows a "Click to turn on sound" banner if a browser
// still blocks it.
//
// Sending: a shared screen is sent as one layer (no simulcast). Marked as detailed content and
// with maintain-resolution, the encoder keeps the full resolution (sharp text) and lowers the
// frame rate when the network is slow, instead of sending a blurry picture. It also gets a
// larger share of the teacher's upload than the camera, and the mic gets the highest network
// priority (sound first, then the screen, then cameras).

import type { Meeting } from './useMeeting'

/* ---------------- sound ---------------- */

/** <audio> elements that were started inside a user gesture (Safari on iPhone needs this). */
const pool: HTMLAudioElement[] = []
/** Enough for everyone whose sound a viewer receives (max_video_streams + 4) plus screen audio. */
const POOL_SIZE = 12
let audioCtx: AudioContext | null = null

const newAudioElement = () => {
  const el = document.createElement('audio')
  el.autoplay = true
  el.setAttribute('playsinline', '')
  el.dataset.roomAudio = ''
  return el
}

/**
 * Call synchronously inside a click (the Join button): lets the class sound play without
 * another click. Chrome and Firefox remember the click for the page; Safari unlocks only the
 * elements played inside the click, so a small pool is started here and reused by the room.
 */
export function unlockAudio(): void {
  if (typeof window === 'undefined') return
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AC) {
      if (!audioCtx) audioCtx = new AC()
      void audioCtx.resume().catch((): undefined => undefined)
    }
  } catch {
    /* no Web Audio */
  }
  while (pool.length < POOL_SIZE) {
    const el = newAudioElement()
    // No source yet: play() rejects, but the call inside the gesture is what unlocks it
    void el.play().catch((): undefined => undefined)
    pool.push(el)
  }
}

/** An <audio> element for one remote track (an unlocked one when there is one left). */
export const takeAudioElement = (): HTMLAudioElement => pool.pop() ?? newAudioElement()

/** Give an element back once its track is gone. */
export function releaseAudioElement(el: HTMLAudioElement): void {
  el.pause()
  el.srcObject = null
  el.remove()
  if (pool.length < POOL_SIZE) pool.push(el)
}

/** True when the browser refused to start sound without a user gesture. */
export const isAutoplayBlock = (err: unknown) =>
  (err as { name?: string } | null)?.name === 'NotAllowedError'

/** Output device for an element (no-op where the browser cannot pick one). */
export async function setSink(el: HTMLAudioElement, deviceId: string | null | undefined) {
  const withSink = el as HTMLAudioElement & {
    sinkId?: string
    setSinkId?: (id: string) => Promise<void>
  }
  if (!deviceId || typeof withSink.setSinkId !== 'function' || withSink.sinkId === deviceId) return
  try {
    await withSink.setSinkId(deviceId)
  } catch {
    /* device gone or not allowed: stays on the default output */
  }
}

/* ---------------- sending ---------------- */

/**
 * Capture settings for a shared screen (the web SDK does not read the preset's screenshare
 * quality / frame rate; without these it captures at most 5 fps). Full HD is enough for
 * readable text at a bitrate a home connection can send.
 */
export const SCREENSHARE_CONSTRAINTS = {
  width: { max: 1920 },
  height: { max: 1080 },
  frameRate: { ideal: 10, max: 15 },
}

/** Upper bound for the shared screen (one layer). The network estimate lowers it as needed. */
const SCREEN_MAX_BITRATE = 2_500_000

type SenderLike = {
  getParameters: () => RTCRtpSendParameters
  setParameters: (p: RTCRtpSendParameters) => Promise<void>
}
type ProducerLike = {
  kind?: string
  closed?: boolean
  track?: MediaStreamTrack | null
  appData?: Record<string, unknown>
  rtpSender?: SenderLike
}
type Encoding = RTCRtpEncodingParameters & {
  priority?: RTCPriorityType
  networkPriority?: RTCPriorityType
}
type Params = Omit<RTCRtpSendParameters, 'degradationPreference'> & {
  degradationPreference?: string
}

const producersOf = (meeting: Meeting): ProducerLike[] => {
  try {
    return (meeting.self.producers ?? []) as unknown as ProducerLike[]
  } catch {
    return []
  }
}

/** Change a sender's encodings (and top-level params) only when something differs. */
async function update(
  sender: SenderLike,
  encoding: Partial<Encoding>,
  top: { degradationPreference?: string } = {},
) {
  let params: Params
  try {
    params = sender.getParameters() as Params
  } catch {
    return
  }
  if (!params?.encodings?.length) return
  let changed = false
  for (const enc of params.encodings as Encoding[]) {
    for (const [k, v] of Object.entries(encoding) as [keyof Encoding, never][]) {
      if (enc[k] !== v) {
        ;(enc as Record<string, unknown>)[k] = v
        changed = true
      }
    }
  }
  if (top.degradationPreference && params.degradationPreference !== top.degradationPreference) {
    params.degradationPreference = top.degradationPreference
    changed = true
  }
  if (!changed) return
  try {
    await sender.setParameters(params as RTCRtpSendParameters)
  } catch {
    // Some browsers reject a field (e.g. degradationPreference): try the encodings alone
    if (!top.degradationPreference) return
    try {
      const again = sender.getParameters() as Params
      for (const enc of again.encodings as Encoding[]) Object.assign(enc, encoding)
      await sender.setParameters(again as RTCRtpSendParameters)
    } catch {
      /* keep the browser defaults */
    }
  }
}

/**
 * Tune what you send (idempotent; run after your mic, camera or screen changes):
 * - mic: highest priority, so sound stays smooth when the upload is busy
 * - shared screen: content hint "detail" + maintain-resolution (sharp text, lower fps when the
 *   network is slow), a higher bitrate share than the camera
 * - camera: a lower share while you share your screen (like Google Meet), normal otherwise
 */
export async function tuneSenders(meeting: Meeting): Promise<void> {
  const producers = producersOf(meeting).filter((p) => !p.closed && p.rtpSender)
  const sharing = producers.some((p) => p.kind === 'video' && p.appData?.screenShare)
  await Promise.all(
    producers.map((p) => {
      const sender = p.rtpSender!
      if (p.kind === 'audio' && !p.appData?.screenShare)
        return update(sender, { priority: 'high', networkPriority: 'high' })
      if (p.kind === 'video' && p.appData?.screenShare) {
        const track = p.track
        if (track && 'contentHint' in track && track.contentHint !== 'detail') {
          try {
            track.contentHint = 'detail'
          } catch {
            /* read-only in this browser */
          }
        }
        return update(
          sender,
          { priority: 'high', networkPriority: 'medium', maxBitrate: SCREEN_MAX_BITRATE },
          { degradationPreference: 'maintain-resolution' },
        )
      }
      if (p.kind === 'video') {
        const level: RTCPriorityType = sharing ? 'very-low' : 'low'
        return update(sender, { priority: level, networkPriority: level })
      }
      return undefined
    }),
  ).catch((): undefined => undefined)
}
