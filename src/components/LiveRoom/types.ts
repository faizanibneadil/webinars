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
}

export type RoomRole = 'presenter' | 'viewer'

/** What a presenter allowed a student to use on stage. */
export type StageAllowance = { audio: boolean; video: boolean }

/** Broadcast message types sent between participants of a class. */
export const MSG_STAGE_ALLOW = 'class-stage-allow'
export const MSG_CLASS_ENDED = 'class-ended'
/** A presenter who just joined asks the other presenters for the allowances they know. */
export const MSG_ALLOW_SYNC = 'class-allow-sync'
/** Answer to MSG_ALLOW_SYNC: { allowances: JSON of Record<userId, StageAllowance> } */
export const MSG_ALLOW_STATE = 'class-allow-state'

/** A presenter who just joined asks the other presenters whom they admitted this session. */
export const MSG_ADMIT_SYNC = 'class-admit-sync'
/**
 * Between presenters: students admitted from the waiting room (`add`) or no longer welcome
 * (`remove`: denied or removed from the class). Both are JSON lists of admission keys.
 */
export const MSG_ADMIT_STATE = 'class-admit-state'

/** Students get the mic only unless the presenter allowed more (user decision). */
export const DEFAULT_ALLOWANCE: StageAllowance = { audio: true, video: false }

export const isPresenterPreset = (preset?: string | null) =>
  typeof preset === 'string' && preset.startsWith('webinar_presenter')

export const WHITEBOARD_PLUGIN_ID = 'whiteboard'
export const WHITEBOARD_URL = 'https://whiteboard-v2.plugins.realtime.cloudflare.com/'
