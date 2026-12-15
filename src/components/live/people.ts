import { isPresenterPreset } from './types'
import type { Meeting } from './useMeeting'

/** One person in the room, read from the SDK (self or a remote participant). */
export type Person = {
  peerId: string
  userId: string
  /** Our app's user id (RealtimeKit custom participant id), when known. */
  appUserId: number | null
  name: string
  isSelf: boolean
  presenter: boolean
  audio: boolean
  video: boolean
  videoTrack: MediaStreamTrack | null
  screen: boolean
  screenTrack: MediaStreamTrack | null
  stage: string
  onStage: boolean
  /** The SDK participant (for host actions). Null for self. */
  remote: RemoteParticipant | null
}

type RemoteParticipant = ReturnType<Meeting['participants']['joined']['toArray']>[number]

type Flags = { recorder?: unknown; hiddenParticipant?: unknown; hidden_participant?: unknown }

const appId = (v: unknown) => {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

const isHidden = (p: { flags?: Flags; presetName?: string }) =>
  Boolean(p.flags?.recorder || p.flags?.hiddenParticipant || p.flags?.hidden_participant)

export function readPeople(meeting: Meeting): Person[] {
  const self = meeting.self
  const selfPresenter = isPresenterPreset(self.presetName)
  const selfStage = String(self.stageStatus ?? '')
  const me: Person = {
    peerId: self.id,
    userId: self.userId,
    appUserId: appId((self as { customParticipantId?: string }).customParticipantId),
    name: self.name || 'You',
    isSelf: true,
    presenter: selfPresenter,
    audio: self.audioEnabled,
    video: self.videoEnabled,
    videoTrack: self.videoEnabled ? (self.videoTrack ?? null) : null,
    screen: self.screenShareEnabled,
    screenTrack: self.screenShareEnabled ? (self.screenShareTracks?.video ?? null) : null,
    stage: selfStage,
    onStage: selfStage === 'ON_STAGE' || selfPresenter,
    remote: null,
  }
  const others: Person[] = meeting.participants.joined
    .toArray()
    .filter((p) => !isHidden(p as { flags?: Flags }))
    .map((p) => {
      const presenter = isPresenterPreset(p.presetName)
      const stage = String(p.stageStatus ?? '')
      return {
        peerId: p.id,
        userId: p.userId,
        appUserId: appId(p.customParticipantId),
        name: p.name || 'Guest',
        isSelf: false,
        presenter,
        audio: p.audioEnabled,
        video: p.videoEnabled,
        videoTrack: p.videoEnabled ? (p.videoTrack ?? null) : null,
        screen: p.screenShareEnabled,
        screenTrack: p.screenShareEnabled ? (p.screenShareTracks?.video ?? null) : null,
        stage,
        onStage: stage === 'ON_STAGE' || presenter,
        remote: p,
      }
    })
  return [me, ...others]
}

export const initials = (name: string) =>
  name
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?'
