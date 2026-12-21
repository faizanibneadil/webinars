import type { Person } from '../people'
import type { Meeting } from '../useMeeting'

/** The SDK object that binds a person's camera and screen to <video> elements. */
export type VideoTarget = {
  registerVideoElement: (el: HTMLVideoElement, isPreview?: boolean) => void
  deregisterVideoElement: (el?: HTMLVideoElement, isPreview?: boolean) => void
  registerScreenshareVideoElement: (el: HTMLVideoElement) => void
  deregisterScreenshareVideoElement: (el: HTMLVideoElement) => void
}

export const videoTargetOf = (meeting: Meeting, p: Person) =>
  (p.isSelf ? meeting.self : p.remote) as unknown as VideoTarget | null
