import React, { memo } from 'react'

import {
  type ArrowShape,
  type BoardColor,
  type BoxShape,
  FONT_SIZE,
  LINE_HEIGHT,
  LINE_WIDTH,
  type Shape,
} from './boardItems'

export const COLOR_CLASS: Record<BoardColor, string> = {
  ink: 'text-board',
  red: 'text-red-600',
  blue: 'text-blue-600',
  green: 'text-green-600',
}

const ARROW_HEAD = 24

/** A stroke through its points, rounded between them so handwriting looks smooth. */
function pencilPath(p: number[]): string {
  if (p.length === 2) return `M${p[0]} ${p[1]}h.01`
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2)
    d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`
}

function arrowPath(x1: number, y1: number, x2: number, y2: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const head = Math.min(ARROW_HEAD, Math.hypot(x2 - x1, y2 - y1) / 2)
  const wing = (turn: number) =>
    `${x2 - head * Math.cos(angle + turn)} ${y2 - head * Math.sin(angle + turn)}`
  return `M${x1} ${y1}L${x2} ${y2}M${wing(0.5)}L${x2} ${y2}L${wing(-0.5)}`
}

function Box({ shape: s }: { shape: BoxShape }) {
  if (s.kind === 'rectangle') return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={6} />
  if (s.kind === 'ellipse')
    return <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} />
  return <path d={`M${s.x + s.w / 2} ${s.y}L${s.x + s.w} ${s.y + s.h}H${s.x}Z`} />
}

/** The look all drawn lines share. */
function Line({
  kind,
  color,
  children,
}: {
  kind: Shape['kind']
  color: BoardColor
  children: React.ReactNode
}) {
  return (
    <g
      data-shape={kind}
      fill="none"
      stroke="currentColor"
      strokeWidth={LINE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={COLOR_CLASS[color]}
    >
      {children}
    </g>
  )
}

/** An arrow between two points. Plain numbers, so it is drawn again only when an end moves. */
export const BoardArrow = memo(function BoardArrow({
  color,
  x1,
  y1,
  x2,
  y2,
}: {
  color: BoardColor
  x1: number
  y1: number
  x2: number
  y2: number
}) {
  return (
    <Line kind="arrow" color={color}>
      <path d={arrowPath(x1, y1, x2, y2)} />
    </Line>
  )
})

/** Any other drawn shape. */
export const BoardShape = memo(function BoardShape({
  shape,
}: {
  shape: Exclude<Shape, ArrowShape>
}) {
  if (shape.kind !== 'text')
    return (
      <Line kind={shape.kind} color={shape.color}>
        {shape.kind === 'pencil' ? <path d={pencilPath(shape.points)} /> : <Box shape={shape} />}
      </Line>
    )
  return (
    <text
      data-shape="text"
      fontSize={FONT_SIZE}
      className={`${COLOR_CLASS[shape.color]} fill-current font-sans whitespace-pre`}
    >
      {shape.text.split('\n').map((line, i) => (
        <tspan key={i} x={shape.x} y={shape.y + i * LINE_HEIGHT + FONT_SIZE * 0.985}>
          {line}
        </tspan>
      ))}
    </text>
  )
})
