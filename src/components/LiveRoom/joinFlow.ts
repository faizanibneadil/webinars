'use client'

// Joining a live class: the network and SDK steps, kept apart from the screens in LiveRoom.
//
// The lobby starts the slow parts early: it preloads the SDK chunk when the browser is idle,
// and for a class that is already live it fetches the join token and initialises the client
// (camera / mic permission prompt included) while the user reads the lobby. The click then
// only joins the room.

import type { ServerActions } from '@/actions'
import { ApiError, unwrap } from '@/utilities/unwrap'

import { SCREENSHARE_CONSTRAINTS } from './media'
import type { RoomClass, RoomRole } from './types'
import type { Meeting } from './useMeeting'

export type JoinResponse = {
  authToken: string
  role: RoomRole
  preset: string
  webinar: { status: RoomClass['status'] }
}

export type LiveStatus = {
  status: RoomClass['status']
  startTime: string | null
  canJoin: boolean
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/* ---------------- SDK chunk ---------------- */

let sdk: Promise<typeof import('@cloudflare/realtimekit')> | null = null

/** Load the RealtimeKit SDK chunk once (about 0.9 MB); later calls share the same promise. */
export const loadSdk = () => {
  if (!sdk) {
    sdk = import('@cloudflare/realtimekit')
    sdk.catch(() => {
      sdk = null
    })
  }
  return sdk
}

/** Preload the SDK when the browser is idle (lobby mount). */
export const preloadSdk = (): (() => void) => {
  if (typeof window === 'undefined') return (): undefined => undefined
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number
    cancelIdleCallback?: (id: number) => void
  }
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(() => void loadSdk().catch((): undefined => undefined), {
      timeout: 2000,
    })
    return () => w.cancelIdleCallback?.(id)
  }
  const t = window.setTimeout((): void => void loadSdk().catch((): undefined => undefined), 300)
  return () => window.clearTimeout(t)
}

/* ---------------- server actions ---------------- */

type LiveActions = Pick<ServerActions['live'], 'join' | 'status'>

/** Retries left when the live class service is busy (RealtimeKit rate limit, 503). */
const BUSY_TRIES = 5

/**
 * Get a join token (live.join action). When the server answers realtime_busy it waits the
 * time the server asks for (with jitter) and tries again; `onBusy` gets the wait in seconds
 * for the screen. Waiting happens here in the browser, between action calls, so it never
 * holds up other actions.
 */
export async function postJoin(
  live: LiveActions,
  id: number,
  onBusy?: (seconds: number) => void,
): Promise<JoinResponse> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await unwrap(live.join(id))
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 503 &&
        err.code === 'realtime_busy' &&
        attempt < BUSY_TRIES
      ) {
        const seconds = Math.min(30, Math.max(1, Math.ceil(Number(err.retryAfter) || 3)))
        onBusy?.(seconds)
        // Jitter, so 300 waiting students don't all come back in the same second
        await sleep(seconds * 1000 + Math.random() * 1500)
        continue
      }
      throw err
    }
  }
}

/** The cheap check the waiting room polls (live.status action, no RealtimeKit call). */
export const getLiveStatus = (live: LiveActions, id: number): Promise<LiveStatus> =>
  unwrap(live.status(id))

/* ---------------- client ---------------- */

export type Devices = { audio: boolean; video: boolean }

/**
 * Initialise the RealtimeKit client (not joined yet). Asks for the camera / mic that are on, so
 * the browser's permission prompt shows in the lobby. Students start with both off.
 */
export async function initClient(join: JoinResponse, devices: Devices): Promise<Meeting> {
  const { default: RealtimeKitClient } = await loadSdk()
  const canProduce = join.role === 'presenter'
  // Class sound is played by RoomAudio.tsx. Don't turn on modules.experimentalAudioPlayback or
  // add the RTK UI kit: every voice would then play twice.
  return RealtimeKitClient.init({
    authToken: join.authToken,
    defaults: {
      audio: canProduce && devices.audio,
      video: canProduce && devices.video,
      // The SDK ignores the preset's screenshare settings (5 fps cap otherwise)
      mediaConfiguration: { screenshare: SCREENSHARE_CONSTRAINTS },
    },
  })
}

/**
 * Join the room; presenters also step on stage and get the mic / camera they picked.
 * Students go to the waiting room first ('waitlisted') until a teacher lets them in; the SDK
 * then joins them by itself (self 'roomJoined') or turns them away (self 'roomLeft' rejected).
 */
export async function enterMeeting(
  meeting: Meeting,
  presenter: boolean,
  devices: Devices,
): Promise<'joined' | 'waitlisted'> {
  await meeting.join()
  if (!presenter) return isWaitlisted(meeting) ? 'waitlisted' : 'joined'
  await stepOnStage(meeting)
  // The lobby may have changed the choice after the client was initialised
  const self = meeting.self
  const media: Promise<unknown>[] = []
  if (devices.audio !== self.audioEnabled)
    media.push(devices.audio ? self.enableAudio() : self.disableAudio())
  if (devices.video !== self.videoEnabled)
    media.push(devices.video ? self.enableVideo() : self.disableVideo())
  await Promise.all(media.map((t) => t.catch((): undefined => undefined)))
  return 'joined'
}

/** Presenters always stand on the stage. The SDK lets them join it only after asking for access. */
export async function stepOnStage({ stage }: Meeting): Promise<void> {
  try {
    if (stage.status === 'OFF_STAGE') await stage.requestAccess()
    if (stage.status === 'ACCEPTED_TO_JOIN_STAGE') await stage.join()
  } catch {
    /* still in the room, only without mic and camera; joining again retries */
  }
}

/** True while you wait for a teacher to let you in. */
export const isWaitlisted = (meeting: Meeting) => {
  const self = meeting.self as unknown as { roomState?: string; waitlistStatus?: string }
  return (
    self.roomState === 'waitlisted' ||
    (!meeting.self.roomJoined && self.waitlistStatus === 'waiting')
  )
}

/** Leave a meeting quietly (page hide, unmount, a prepared client that was never used). */
export const leaveQuietly = (m: Meeting | null | undefined) => {
  if (!m) return
  try {
    void m.leave().catch((): undefined => undefined)
  } catch {
    /* not joined */
  }
}
