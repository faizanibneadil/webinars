import React from 'react'

import { site } from '@/lib/site'

export const faq: { q: string; a: string }[] = [
  {
    q: 'Is it really free?',
    a: 'Yes. There are no fees, no ads and no payment details. Classes are given for free.',
  },
  {
    q: 'Do I need to install anything?',
    a: 'No. Classes run in Chrome, Safari, Edge or Firefox on a phone, tablet or computer.',
  },
  {
    q: 'Will other students see or hear me?',
    a: 'No. Your mic and camera stay off unless you raise your hand and the teacher lets you on stage. Only what the teacher allows turns on, and you can mute, turn your camera off or leave the stage at any time. You can also lower your hand before the teacher answers.',
  },
  {
    q: 'What if my internet is slow?',
    a: 'Close other tabs and stay near your Wi-Fi. If you drop out, the class tries to reconnect on its own, or you can rejoin from your dashboard and catch the rest in the recording.',
  },
  {
    q: 'Why do some classes need approval?',
    a: 'Some courses are for a specific group. Ask to join and the teacher will review it.',
  },
  { q: 'How long can I watch recordings?', a: site.recordingRetention },
]

/** Questions, as native details/summary (no JavaScript). */
export const Faq = () => (
  <section className="section" id="questions" aria-labelledby="faq-title">
    <div className="container lp-split">
      <div className="split-head">
        <h2 id="faq-title">Questions</h2>
      </div>
      <div className="faq">
        {faq.map(({ q, a }) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
)
