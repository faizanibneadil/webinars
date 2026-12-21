import { rtk } from './rtk'
import { RealtimeBusyError, RealtimeError } from './errors'

export type RtkParticipant = {
  id: string
  token?: string
  custom_participant_id?: string
  preset_name?: string
}

const listParticipants = async (meetingId: string): Promise<RtkParticipant[]> => {
  const all: RtkParticipant[] = []
  for (let page = 1; page <= 50; page++) {
    const batch = await rtk<RtkParticipant[]>(`/meetings/${meetingId}/participants`, {
      query: { page_no: page, per_page: 100 },
    })
    if (!Array.isArray(batch) || !batch.length) break
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all
}

/**
 * Adds a user to a meeting and returns a fresh auth token. If the user was already added
 * (same custom id), their participant is updated to the right preset and the token refreshed.
 */
export const addParticipant = async (
  meetingId: string,
  input: { userId: string; name: string; preset: string; picture?: string; expiresOn?: Date },
): Promise<{ participantId: string; token: string }> => {
  const token = input.expiresOn ? { expires_on: input.expiresOn.toISOString() } : undefined
  try {
    const p = await rtk<RtkParticipant>(`/meetings/${meetingId}/participants`, {
      body: {
        name: input.name,
        preset_name: input.preset,
        custom_participant_id: input.userId,
        ...(input.picture ? { picture: input.picture } : {}),
        ...(token ? { token } : {}),
      },
    })
    if (!p?.token) throw new RealtimeError('RealtimeKit returned no participant token')
    return { participantId: p.id, token: p.token }
  } catch (err) {
    // Already a participant: reuse it (fix the preset if the user's role changed)
    if (
      !(err instanceof RealtimeError) ||
      err instanceof RealtimeBusyError ||
      err.status >= 500 ||
      err.status === 401 ||
      err.status === 403
    ) {
      throw err
    }
    const existing = (await listParticipants(meetingId)).find(
      (p) => p.custom_participant_id === input.userId,
    )
    if (!existing) throw err
    if (existing.preset_name !== input.preset) {
      await rtk(`/meetings/${meetingId}/participants/${existing.id}`, {
        method: 'PATCH',
        body: { name: input.name, preset_name: input.preset },
      })
    }
    const refreshed = await rtk<{ token: string }>(
      `/meetings/${meetingId}/participants/${existing.id}/token`,
      { method: 'POST', body: token ?? {} },
    )
    if (!refreshed?.token) throw err
    return { participantId: existing.id, token: refreshed.token }
  }
}

/**
 * New token for a participant we already know (no add-participant call, no list). Changes the
 * preset first when it differs (role or class feature change). Old tokens stay valid until
 * they expire. A 404 means the participant is gone: the caller adds them again.
 */
export const refreshParticipant = async (
  meetingId: string,
  participantId: string,
  input: { preset?: string; name?: string; expiresOn?: Date },
): Promise<{ participantId: string; token: string }> => {
  if (input.preset) {
    await rtk(`/meetings/${meetingId}/participants/${participantId}`, {
      method: 'PATCH',
      body: { preset_name: input.preset, ...(input.name ? { name: input.name } : {}) },
    })
  }
  const refreshed = await rtk<{ token: string }>(
    `/meetings/${meetingId}/participants/${participantId}/token`,
    { method: 'POST', body: input.expiresOn ? { expires_on: input.expiresOn.toISOString() } : {} },
  )
  if (!refreshed?.token) throw new RealtimeError('RealtimeKit returned no participant token')
  return { participantId, token: refreshed.token }
}

/**
 * Deletes a user's participant from a meeting: revokes all their tokens and removes them from
 * the live session at once. Returns false when the user was never added.
 */
export const removeParticipant = async (meetingId: string, userId: string): Promise<boolean> => {
  const existing = (await listParticipants(meetingId)).filter(
    (p) => p.custom_participant_id === userId,
  )
  for (const p of existing) {
    await rtk(`/meetings/${meetingId}/participants/${p.id}`, { method: 'DELETE' })
  }
  return existing.length > 0
}
