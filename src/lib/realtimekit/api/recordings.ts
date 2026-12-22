import { rtk } from './rtk'
import { RealtimeError } from './errors'

export type RtkRecording = {
  id: string
  status: 'INVOKED' | 'RECORDING' | 'UPLOADING' | 'UPLOADED' | 'ERRORED' | 'PAUSED'
  meeting_id?: string
  download_url?: string | null
  download_url_expiry?: string | null
  file_size?: number | string | null
  recording_duration?: number | null
  output_file_name?: string | null
  started_time?: string | null
  stopped_time?: string | null
}

/** `url`: the page to film; without it RealtimeKit films its own layout with everyone in it. */
export const startRecording = (meetingId: string, fileNamePrefix?: string, url?: string) =>
  rtk<RtkRecording>('/recordings', {
    body: {
      meeting_id: meetingId,
      ...(fileNamePrefix ? { file_name_prefix: fileNamePrefix } : {}),
      ...(url ? { url } : {}),
    },
  })

/** The running recording of a meeting, or null when nothing is being recorded. */
export const getActiveRecording = async (meetingId: string): Promise<RtkRecording | null> => {
  try {
    const rec = await rtk<RtkRecording>(`/recordings/active-recording/${meetingId}`)
    return rec?.id ? rec : null
  } catch (err) {
    if (err instanceof RealtimeError && (err.status === 404 || err.status === 400)) return null
    throw err
  }
}

export const stopRecording = (recordingId: string) =>
  rtk<RtkRecording>(`/recordings/${recordingId}`, { method: 'PUT', body: { action: 'stop' } })

export const getRecording = (recordingId: string) => rtk<RtkRecording>(`/recordings/${recordingId}`)

export const listMeetingRecordings = async (meetingId: string): Promise<RtkRecording[]> => {
  const PER_PAGE = 100
  const all: RtkRecording[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= 20; page++) {
    const data = await rtk<RtkRecording[] | { recordings?: RtkRecording[] }>('/recordings', {
      query: { meeting_id: meetingId, page_no: page, per_page: PER_PAGE },
    })
    const batch = Array.isArray(data) ? data : (data?.recordings ?? [])
    const fresh = batch.filter((r) => r?.id && !seen.has(r.id))
    for (const r of fresh) seen.add(r.id)
    all.push(...fresh)
    // Stop on a short page, or when the API ignores page_no and repeats the same list
    if (batch.length < PER_PAGE || !fresh.length) break
  }
  return all.filter((r) => !r.meeting_id || r.meeting_id === meetingId)
}
