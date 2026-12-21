import { rtk } from './rtk'

export type RtkPreset = { id: string; name: string }

export const listPresets = async (): Promise<RtkPreset[]> => {
  const data = await rtk<RtkPreset[]>('/presets', { query: { per_page: 100 } })
  return Array.isArray(data) ? data : []
}

export const createPreset = (preset: object) => rtk<RtkPreset>('/presets', { body: preset })

export const updatePreset = (id: string, preset: object) =>
  rtk<RtkPreset>(`/presets/${id}`, { method: 'PATCH', body: preset })
