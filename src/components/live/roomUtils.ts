import type { StageAllowance } from './types'
import type { Meeting } from './useMeeting'

export const deviceErrorText = (kind: string, message: string) => {
  const what =
    kind === 'audio' ? 'microphone' : kind === 'screenshare' ? 'screen sharing' : 'camera'
  if (message === 'DENIED' || message === 'SYSTEM_DENIED')
    return `Your browser blocked the ${what}. Allow it in the address bar settings, then try again.`
  if (message === 'COULD_NOT_START')
    return `Could not start the ${what}. Another app may be using it.`
  if (message === 'NO_DEVICES_AVAILABLE') return `No ${what} found on this device.`
  return `There was a problem with the ${what}.`
}

export const sameAllowance = (a: StageAllowance, b: StageAllowance) =>
  a.audio === b.audio && a.video === b.video

export const allowanceText = (a: StageAllowance) =>
  a.audio && a.video
    ? 'Your mic and camera are allowed.'
    : a.video
      ? 'Your camera is allowed.'
      : 'Your mic is allowed.'

export const readAllowance = (v: unknown): StageAllowance | null => {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.audio !== 'boolean' || typeof o.video !== 'boolean') return null
  if (!o.audio && !o.video) return null
  return { audio: o.audio, video: o.video }
}

/** Wait until check() is true or the time is up. */
export const waitFor = async (check: () => boolean, ms: number) => {
  const until = Date.now() + ms
  while (!check() && Date.now() < until) await new Promise((r) => setTimeout(r, 100))
}

export const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

export const elapsed = (from: Date | undefined, now: number) => {
  if (!from) return null
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

export function safeRequests(meeting: Meeting) {
  try {
    return meeting.stage.getAccessRequests()?.stageRequests ?? []
  } catch {
    return []
  }
}
