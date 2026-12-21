import type { Where } from 'payload'

/**
 * Rewrites a webinar `where` so it applies through a relationship field of another
 * collection: `{ host: ... }` -> `{ 'webinar.host': ... }`, `{ id: ... }` -> `{ webinar: ... }`.
 * The database joins the webinar row, so no list of webinar ids has to be loaded first.
 */
export const throughRelation = (where: Where, field: string): Where => {
  const out: Where = {}
  for (const [key, value] of Object.entries(where)) {
    if ((key === 'and' || key === 'or') && Array.isArray(value)) {
      out[key] = (value as Where[]).map((w) => throughRelation(w, field))
    } else {
      out[key === 'id' ? field : `${field}.${key}`] = value as Where[string]
    }
  }
  return out
}
