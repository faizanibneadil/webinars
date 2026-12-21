import type { Person } from './getPeople'

export const personLabel = (p?: Person | null) => (p ? p.name || p.username : 'Unknown user')
