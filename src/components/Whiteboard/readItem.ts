import {
  BOARD_COLORS,
  BOX_KINDS,
  type BoardColor,
  type BoardItem,
  type BoxKind,
  MAX_POINTS,
  MAX_TEXT,
} from './boardItems'

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** An item from a class message or the tab's saved copy, or null when it is not one. */
export function readItem(value: unknown): BoardItem | null {
  if (typeof value !== 'object' || value === null) return null
  const o = value as Record<string, unknown>
  const { id, v, kind } = o
  if (typeof id !== 'string' || !id || id.length > 40 || !isNumber(v)) return null
  const numbers = (...keys: string[]) => keys.every((k) => isNumber(o[k]))
  // 'open', 'view' and 'clear' are single items with a fixed id; no shape may take their id
  if (kind === 'open') return id === kind ? { id, v, kind, on: o.on === true } : null
  if (kind === 'clear') return id === kind ? { id, v, kind } : null
  if (kind === 'view') {
    if (id !== kind || !numbers('x', 'y', 'w') || (o.w as number) <= 0) return null
    return { id, v, kind, x: o.x as number, y: o.y as number, w: o.w as number }
  }
  if (id === 'open' || id === 'view' || id === 'clear') return null
  if (kind === 'gone') return { id, v, kind }

  if (!BOARD_COLORS.includes(o.color as BoardColor)) return null
  const drawn = { id, v, color: o.color as BoardColor }
  if (kind === 'pencil') {
    const points = o.points
    const ok =
      Array.isArray(points) &&
      points.length >= 2 &&
      points.length % 2 === 0 &&
      points.length <= MAX_POINTS * 2 &&
      points.every(isNumber)
    return ok ? { ...drawn, kind, points } : null
  }
  if (kind === 'arrow') {
    if (!numbers('x1', 'y1', 'x2', 'y2')) return null
    const end = (e: unknown) => (typeof e === 'string' ? e : '')
    const { x1, y1, x2, y2 } = o as Record<string, number>
    return { ...drawn, kind, x1, y1, x2, y2, from: end(o.from), to: end(o.to) }
  }
  if (!numbers('x', 'y', 'w', 'h')) return null
  const { x, y, w, h } = o as Record<string, number>
  if (kind === 'text') {
    if (typeof o.text !== 'string' || o.text.length > MAX_TEXT) return null
    return { ...drawn, kind, x, y, w, h, text: o.text }
  }
  return BOX_KINDS.includes(kind as BoxKind)
    ? { ...drawn, kind: kind as BoxKind, x, y, w, h }
    : null
}

/** The items in a JSON list, leaving out anything unusable. */
export function readItems(json: unknown): BoardItem[] {
  try {
    const list: unknown = JSON.parse(String(json))
    return Array.isArray(list) ? list.map(readItem).filter((i) => i !== null) : []
  } catch {
    return []
  }
}
