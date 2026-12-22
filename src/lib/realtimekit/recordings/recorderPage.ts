import { getPublicUrl } from '@/lib/realtimekit/appSetup'
import { sha256Hex } from '@/lib/realtimekit/webhook/sha256Hex'

/**
 * Secret part of a class's recorder page address. The cloud recorder has no login, so this is
 * what keeps others from looking classes up there. It opens the page only: the class itself
 * needs the token RealtimeKit adds.
 */
export const recorderKey = (webinarId: number) =>
  sha256Hex(`${process.env.PAYLOAD_SECRET}:recorder:${webinarId}`)

/**
 * The page the cloud recorder opens and films: the stage only (components/Recorder).
 * Undefined where the recorder cannot reach this app (local development); RealtimeKit then
 * films its own layout. The key is in the path, because RealtimeKit adds its own query.
 */
export const recorderUrl = async (webinarId: number): Promise<string | undefined> => {
  // Not the request's own address: it is not the public one for a server action
  const base = getPublicUrl()
  if (!base) return undefined
  return `${base}/record/${webinarId}/${await recorderKey(webinarId)}`
}
