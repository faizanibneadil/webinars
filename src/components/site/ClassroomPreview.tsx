import React from 'react'

import { IconHand } from '../ui/icons'

/** Illustration of a live class: whiteboard, people tiles with a raised hand, and chat. */
export const ClassroomPreview = () => (
  <div
    className="classroom"
    role="img"
    aria-label="A live class with a shared whiteboard, student video tiles, a raised hand and chat"
  >
    <div className="classroom-bar" aria-hidden>
      <strong>Algebra basics, class 4</strong>
      <span className="count">24 students</span>
      <span className="rec">Recording</span>
    </div>
    <div className="classroom-grid" aria-hidden>
      <div className="board-pane">
        <svg
          viewBox="0 0 640 360"
          fill="none"
          stroke="#f4f7f3"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* axes */}
          <path d="M70 300V50M70 300h300" opacity="0.85" />
          <path d="M62 62l8-12 8 12M358 292l12 8-12 8" opacity="0.85" />
          {/* line y = 2x + 1 */}
          <path d="M80 280 L350 80" stroke="#ffc83d" strokeWidth="4" />
          <circle cx="150" cy="228" r="6" fill="#ffc83d" stroke="none" />
          <circle cx="260" cy="146" r="6" fill="#ffc83d" stroke="none" />
          {/* handwritten-ish formula */}
          <text
            x="410"
            y="110"
            fill="#f4f7f3"
            stroke="none"
            fontSize="38"
            fontFamily="var(--font-display)"
            fontWeight="700"
          >
            y = 2x + 1
          </text>
          <path d="M410 128 C470 136 540 132 600 124" stroke="#ffc83d" strokeWidth="3" />
          <text
            x="410"
            y="190"
            fill="#b9cbc2"
            stroke="none"
            fontSize="24"
            fontFamily="var(--font-body)"
          >
            slope = 2
          </text>
          <text
            x="410"
            y="230"
            fill="#b9cbc2"
            stroke="none"
            fontSize="24"
            fontFamily="var(--font-body)"
          >
            starts at 1
          </text>
          <path d="M520 285c20-30 50-30 70 0" opacity="0.5" />
        </svg>
      </div>
      <div className="side-pane">
        <div className="tiles">
          <div className="tile">
            <span className="avatar" style={{ background: '#ffc83d' }}>
              T
            </span>
            <span className="who">Teacher</span>
          </div>
          <div className="tile">
            <span className="avatar" style={{ background: '#9fd8c0' }}>
              A
            </span>
            <span className="who">Ayesha</span>
            <span className="hand">
              <IconHand width={16} height={16} />
            </span>
          </div>
          <div className="tile">
            <span className="avatar" style={{ background: '#c7d7f5' }}>
              H
            </span>
            <span className="who">Hamza</span>
          </div>
          <div className="tile">
            <span className="avatar" style={{ background: '#f5c7d0' }}>
              S
            </span>
            <span className="who">Sara</span>
          </div>
        </div>
        <div className="chat">
          <p>
            <b>Hamza</b> Why is the slope 2?
          </p>
          <p>
            <b>Sara</b> It goes up 2 for every 1 step right
          </p>
          <p>
            <b>Ayesha</b> Can I try the next one?
          </p>
        </div>
      </div>
    </div>
  </div>
)
