import type { Meeting } from './useMeeting'

/**
 * Sends a class message that may get lost. The SDK throws at once when over its limit of five
 * a second, or while not connected; neither may take the room down.
 */
export async function tryBroadcast(
  meeting: Meeting,
  ...message: Parameters<Meeting['participants']['broadcastMessage']>
): Promise<void> {
  try {
    await meeting.participants.broadcastMessage(...message)
  } catch {
    /* lost: whoever misses it asks again when they reconnect */
  }
}
