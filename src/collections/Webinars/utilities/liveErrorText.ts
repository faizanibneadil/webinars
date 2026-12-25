import { ApiError } from '@/lib/actionResult'

export const NOT_SET_UP =
  'Live classes are not switched on yet. The admin needs to connect Cloudflare RealtimeKit first. You can still plan and edit classes.'

/** Friendly text for errors from the live-class endpoints */
export const liveErrorText = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.code === 'realtime_not_configured') return NOT_SET_UP
    // A refused field says what is wrong; the message itself only names the field
    return Object.values(err.fields)[0] ?? err.message
  }
  return 'Something went wrong. Please try again.'
}
