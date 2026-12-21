import React from 'react'

import { Shot } from '@/components/Shot'

// Where each numbered point sits on the desktop screenshot (percent of width / height)
const points = [
  {
    title: 'Raise your hand.',
    text: 'The teacher sees your hand and can invite you to speak.',
    at: { x: 11.5, y: 95 },
  },
  {
    title: 'Speak when invited.',
    text: 'The teacher lets you use your microphone, camera or both. Mute or leave the stage whenever you like.',
    at: { x: 19, y: 77 },
  },
  {
    title: 'Whiteboard.',
    text: 'Follow every step as the teacher writes and draws.',
    at: { x: 50, y: 16 },
  },
  {
    title: 'Chat.',
    text: 'Ask quick questions in text without interrupting.',
    at: { x: 91, y: 12.4 },
  },
]

export const ROOM_SHOT = {
  desktop: { src: '/landing/room-desktop', width: 1280, height: 800 },
  phone: { src: '/landing/room-phone', width: 780, height: 1080 },
}

/** "Inside a live class": a real screenshot of the room with four numbered points. */
export const LiveRoomShowcase = () => (
  <section className="section on-board showcase" aria-labelledby="room-title">
    <div className="container">
      <div className="showcase-head">
        <h2 id="room-title">A real classroom, not a video call</h2>
        <p>
          The teacher presents and everyone else watches, so the class stays calm. When you have a
          question, you raise your hand.
        </p>
      </div>
      <figure className="showcase-stage">
        <Shot
          className="shot shot-room"
          desktop={ROOM_SHOT.desktop}
          phone={ROOM_SHOT.phone}
          alt="The live class room: the teacher solves an equation on the whiteboard, students ask questions in the chat, and the Raise hand button sits at the bottom"
        />
        <ol className="showcase-markers" aria-hidden>
          {points.map((p, i) => (
            <li key={p.title} style={{ left: `${p.at.x}%`, top: `${p.at.y}%` }}>
              {i + 1}
            </li>
          ))}
        </ol>
      </figure>
      <ol className="showcase-points">
        {points.map((p) => (
          <li key={p.title}>
            <h3>{p.title}</h3>
            <p>{p.text}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
)
