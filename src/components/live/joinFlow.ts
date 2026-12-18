'use client'

// Joining a live class: the network and SDK steps, kept apart from the screens in LiveRoom.
//
// The lobby starts the slow parts early: it preloads the SDK chunk when the browser is idle,
// and for a class that is already live it fetches the join token and initialises the client
// (camera / mic permission prompt included) while the user reads the lobby. The click then
// only joins the room.

import { ApiError } from '@/lib/api'

import { SCREENSHARE_CONSTRAINTS } from './media'
import type { RoomClass, RoomRole } from './types'
import { WHITEBOARD_PLUGIN_ID, WHITEBOARD_URL } from './types'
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

const BOARD_ICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0e2a22" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20l4-4 4 4"/></svg>',
  )

/** The Cloudflare-hosted whiteboard plugin: one iframe per meeting, token in the URL fragment. */
const createWhiteboardFrame = (authToken: string): HTMLIFrameElement => {
  const iframe = document.createElement('iframe')
  iframe.title = 'Whiteboard'
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = 'none'
  iframe.allow = 'clipboard-read; clipboard-write'
  iframe.referrerPolicy = 'no-referrer'
  iframe.src = `${WHITEBOARD_URL}#authToken=${encodeURIComponent(authToken)}`
  return iframe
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

/* ---------------- API ---------------- */

type ErrorBody = { error?: string; message?: string; code?: string; retryAfter?: number }

/** Retries left when the live class service is busy (RealtimeKit rate limit, 503). */
const BUSY_TRIES = 5

/**
 * POST /join. When the server answers 503 realtime_busy it waits the time the server asks for
 * (Retry-After, with jitter) and tries again; `onBusy` gets the wait in seconds for the screen.
 */
export async function postJoin(
  id: number,
  onBusy?: (seconds: number) => void,
): Promise<JoinResponse> {
  for (let attempt = 1; ; attempt++) {
    let res: Response
    try {
      res = await fetch(`/api/webinars/${id}/join`, { method: 'POST', credentials: 'include' })
    } catch {
      throw new ApiError('Could not reach the server. Check your connection and try again.', 0)
    }
    const body = (await res.json().catch(() => ({}))) as ErrorBody & JoinResponse
    if (res.ok) return body
    if (res.status === 503 && body.code === 'realtime_busy' && attempt < BUSY_TRIES) {
      const header = Number(res.headers.get('Retry-After'))
      const hinted = Number(body.retryAfter) || (Number.isFinite(header) ? header : 0) || 3
      const seconds = Math.min(30, Math.max(1, Math.ceil(hinted)))
      onBusy?.(seconds)
      // Jitter, so 300 waiting students don't all come back in the same second
      await sleep(seconds * 1000 + Math.random() * 1500)
      continue
    }
    throw new ApiError(
      body.error || body.message || `Something went wrong (error ${res.status}).`,
      res.status,
      {},
      body.code,
    )
  }
}

/** GET /live-status: the cheap check the waiting room polls (no RealtimeKit call). */
export async function getLiveStatus(id: number): Promise<LiveStatus> {
  let res: Response
  try {
    res = await fetch(`/api/webinars/${id}/live-status`, { credentials: 'include' })
  } catch {
    throw new ApiError('Could not reach the server.', 0)
  }
  const body = (await res.json().catch(() => ({}))) as ErrorBody & LiveStatus
  if (!res.ok)
    throw new ApiError(body.error || body.message || 'Could not check the class.', res.status)
  return body
}

/* ---------------- client ---------------- */

export type Devices = { audio: boolean; video: boolean }

/**
 * Initialise the RealtimeKit client (not joined yet). Asks for the camera / mic that are on, so
 * the browser's permission prompt shows in the lobby. Students start with both off.
 */
export async function initClient(
  join: JoinResponse,
  room: RoomClass,
  devices: Devices,
): Promise<Meeting> {
  const { default: RealtimeKitClient } = await loadSdk()
  const canProduce = join.role === 'presenter'
  return RealtimeKitClient.init({
    authToken: join.authToken,
    defaults: {
      audio: canProduce && devices.audio,
      video: canProduce && devices.video,
      // The SDK ignores the preset's screenshare settings (5 fps cap otherwise)
      mediaConfiguration: { screenshare: SCREENSHARE_CONSTRAINTS },
      plugins: room.whiteboard
        ? [
            {
              id: WHITEBOARD_PLUGIN_ID,
              name: 'Whiteboard',
              icon: BOARD_ICON,
              permissions: { canActivate: canProduce, canDeactivate: canProduce },
              component: createWhiteboardFrame(join.authToken),
            },
          ]
        : [],
    },
  })
}

/** Join the room; presenters also step on stage and get the mic / camera they picked. */
export async function enterMeeting(meeting: Meeting, presenter: boolean, devices: Devices) {
  await meeting.join()
  if (!presenter) return
  const tasks: Promise<unknown>[] = []
  // Presenters always stand on the stage
  if (meeting.stage.status !== 'ON_STAGE') tasks.push(meeting.stage.join())
  await Promise.all(tasks.map((t) => t.catch((): undefined => undefined)))
  // The lobby may have changed the choice after the client was initialised
  const self = meeting.self
  const media: Promise<unknown>[] = []
  if (devices.audio !== self.audioEnabled)
    media.push(devices.audio ? self.enableAudio() : self.disableAudio())
  if (devices.video !== self.videoEnabled)
    media.push(devices.video ? self.enableVideo() : self.disableVideo())
  await Promise.all(media.map((t) => t.catch((): undefined => undefined)))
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
