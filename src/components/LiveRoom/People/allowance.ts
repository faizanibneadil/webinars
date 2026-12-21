import type { StageAllowance } from '../types'

/** What a teacher lets a student use on stage. */
export type AllowChoice = 'audio' | 'video' | 'both'

export const toAllowance = (c: AllowChoice): StageAllowance => ({
  audio: c !== 'video',
  video: c !== 'audio',
})

export const fromAllowance = (a?: StageAllowance): AllowChoice =>
  !a ? 'audio' : a.audio && a.video ? 'both' : a.video ? 'video' : 'audio'

export const choiceLabels: Record<AllowChoice, string> = {
  audio: 'Mic only',
  video: 'Camera only',
  both: 'Mic and camera',
}

export type Who = { userId: string; peerId: string; name: string }
