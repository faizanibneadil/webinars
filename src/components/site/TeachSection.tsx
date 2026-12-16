import Link from 'next/link'
import React from 'react'

import { IconCheck } from '../ui/icons'

const points = [
  'Create courses with many classes, or a single class.',
  'Choose who can join: all students, picked students, or approved enrollments.',
  'Present with screen share and the whiteboard, and teach together with other teachers.',
  'Give a student the mic or camera when they raise a hand.',
  'See attendance and decide which recordings students can watch.',
]

/** "Teaching here": static, indexable copy for teachers. */
export const TeachSection = () => (
  <section className="section section-tint" id="teach" aria-labelledby="teach-title">
    <div className="container lp-split">
      <div className="split-head">
        <h2 id="teach-title">Teaching here</h2>
        <p>
          Teachers are invited and approved by the admin, so students always know who is teaching
          them.
        </p>
        <div className="cta-with-note">
          <Link className="btn btn-dark btn-lg" href="/signup?as=teacher">
            Apply to teach
          </Link>
          <p className="note">Your account starts as pending until the admin approves it.</p>
        </div>
      </div>
      <ul className="checks">
        {points.map((p) => (
          <li key={p}>
            <IconCheck aria-hidden />
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  </section>
)
