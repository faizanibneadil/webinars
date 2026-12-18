import { ApiError } from '@/lib/actionResult'

export const NOT_SET_UP =
  'Live classes are not switched on yet. The admin needs to connect Cloudflare RealtimeKit first. You can still plan and edit classes.'

/** Friendly text for errors from the live-class endpoints */
export const liveErrorText = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.code === 'realtime_not_configured' || err.status === 503) return NOT_SET_UP
    return err.message
  }
  return 'Something went wrong. Please try again.'
}
