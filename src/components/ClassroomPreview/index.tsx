import React from 'react'

import { IconHand } from '@/components/ui/icons'

/**
 * Drawing of a live class (inline SVG and HTML, no images): the whiteboard, the teacher, a
 * student with a raised hand, and two chat lines. On phones it turns into a phone-shaped
 * frame that keeps the hand and the chat. Fixed aspect ratios, so it never shifts the page.
 */
export const ClassroomPreview = () => (
  <div
    className="preview"
    role="img"
    aria-label="A live class: the teacher explains on a whiteboard while a student raises a hand and others ask in chat"
  >
    <div className="pv-top" aria-hidden>
      <strong>Today&apos;s class</strong>
      <span>Whiteboard</span>
    </div>
    <div className="pv-body" aria-hidden>
      <div className="pv-board">
        <svg
          viewBox="0 0 640 360"
          fill="none"
          stroke="#f4f7f3"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          preserveAspectRatio="xMidYMid meet"
        >
          <path d="M70 310V50M70 310h300" opacity="0.85" />
          <path d="M62 62l8-12 8 12M358 302l12 8-12 8" opacity="0.85" />
          <path d="M80 290 L350 90" stroke="#ffc83d" strokeWidth="5" />
          <circle cx="150" cy="238" r="7" fill="#ffc83d" stroke="none" />
          <circle cx="260" cy="156" r="7" fill="#ffc83d" stroke="none" />
          <text
            x="400"
            y="118"
            fill="#f4f7f3"
            stroke="none"
            fontSize="44"
            fontFamily="var(--font-display)"
            fontWeight="700"
          >
            y = 2x + 1
          </text>
          <path d="M400 138 C470 147 545 142 612 132" stroke="#ffc83d" strokeWidth="4" />
          <text x="400" y="200" fill="#b9cbc2" stroke="none" fontSize="28">
            slope = 2
          </text>
          <text x="400" y="244" fill="#b9cbc2" stroke="none" fontSize="28">
            starts at 1
          </text>
        </svg>
      </div>
      <div className="pv-tile pv-teacher">
        <span className="pv-avatar" style={{ background: '#ffc83d' }}>
          T
        </span>
        <span className="pv-name">Teacher</span>
      </div>
      <div className="pv-tile pv-student">
        <span className="pv-avatar" style={{ background: '#9fd8c0' }}>
          A
        </span>
        <span className="pv-name">Ali</span>
        <span className="pv-hand">
          <IconHand width={16} height={16} />
        </span>
      </div>
      <div className="pv-chat">
        <p>
          <b>Sara</b> Why is the slope 2?
        </p>
        <p>
          <b>Omar</b> It goes up 2 for every step right
        </p>
      </div>
    </div>
  </div>
)
