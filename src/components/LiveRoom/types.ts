import type { Webinar } from '@/payload-types'

/** What the live room page passes to the client room. */
export type RoomClass = {
  id: number
  title: string
  status: Webinar['status']
  startTime: string | null
  duration: number
  chat: boolean
  whiteboard: boolean
  /** The class host (app user id): their camera is the one on stage unless a co-host shares */
  hostId: number | null
  /** What the stage shows while camera and screen are off (stage image, else thumbnail) */
  stageImage: string | null
}

export type RoomRole = 'presenter' | 'viewer'

/** Broadcast message types sent between participants of a class. */
export const MSG_CLASS_ENDED = 'class-ended'
/**
 * From a presenter: where the camera bubbles sit and which image the stage shows,
 * { hostX, hostY, coHostX, coHostY, image } (each 0-100 across the room a bubble can move
 * in, see Stage/bubblePosition; image '' for none), plus top (the bubble drawn above) and
 * part (what changed: 'host', 'coHost', 'image', or '' for all; see Stage/stageMessage).
 */
export const MSG_STAGE_STATE = 'class-stage-state'
/** Someone who just joined asks the presenters for MSG_STAGE_STATE. */
export const MSG_STAGE_SYNC = 'class-stage-sync'

/**
 * From a presenter: whiteboard items that changed, or all of them for a newcomer,
 * { items } as a JSON list (the SDK takes no nested objects; see Whiteboard/boardItems).
 */
export const MSG_BOARD = 'class-board'
/** Someone who just joined asks the presenters for MSG_BOARD. */
export const MSG_BOARD_SYNC = 'class-board-sync'

/** A presenter who just joined asks the other presenters whom they admitted this session. */
export const MSG_ADMIT_SYNC = 'class-admit-sync'
/**
 * Between presenters: students admitted from the waiting room (`add`) or no longer welcome
 * (`remove`: denied or removed from the class). Both are JSON lists of admission keys.
 */
export const MSG_ADMIT_STATE = 'class-admit-state'

/** Broadcast target: the teachers only (both presenter presets). */
export const PRESENTERS = { presetNames: ['webinar_presenter', 'webinar_presenter_noboard'] }

export const isPresenterPreset = (preset?: string | null) =>
  typeof preset === 'string' && preset.startsWith('webinar_presenter')

