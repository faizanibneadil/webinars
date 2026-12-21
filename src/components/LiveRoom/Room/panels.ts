import { Hand, type LucideIcon, MessageSquare, Settings, Users } from 'lucide-react'

/** The side panels (laptop) and tabs (phone) of the room. */
export type PanelId = 'chat' | 'people' | 'hands' | 'devices'

export const panelInfo: Record<PanelId, { label: string; title: string; Icon: LucideIcon }> = {
  chat: { label: 'Chat', title: 'Chat', Icon: MessageSquare },
  people: { label: 'People', title: 'People', Icon: Users },
  hands: { label: 'Hands', title: 'Raised hands', Icon: Hand },
  devices: { label: 'Devices', title: 'Devices', Icon: Settings },
}

/** Panels this person gets: chat when the class has it, raised hands for teachers only. */
export function panelsFor({ presenter, chat }: { presenter: boolean; chat: boolean }): PanelId[] {
  const list: PanelId[] = []
  if (chat) list.push('chat')
  list.push('people')
  if (presenter) list.push('hands')
  list.push('devices')
  return list
}
