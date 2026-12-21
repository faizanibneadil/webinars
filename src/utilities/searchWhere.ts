import type { Where } from 'payload'

import { searchWords } from './searchWords'

/**
 * Text search over title, topic and description (null when the query is empty). The
 * database `like` treats `%` and `_` as wildcards and can't escape them, so those are sent
 * as word breaks here and matchesSearch() then checks the real text.
 */
export const searchWhere = (q: string | null | undefined, fields: string[]): Where | null => {
  const words = searchWords(q)
    .flatMap((w) => w.split(/[%_\\]+/))
    .filter(Boolean)
  if (!searchWords(q).length) return null
  // Only wildcard characters: nothing to narrow in the database, matchesSearch() does it
  if (!words.length) return { or: fields.map((f) => ({ [f]: { exists: true } })) }
  const text = words.join(' ')
  return { or: fields.map((f) => ({ [f]: { like: text } })) }
}
