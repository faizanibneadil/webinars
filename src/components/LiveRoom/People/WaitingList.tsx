'use client'

import React from 'react'

import { panelStyles } from '../panelStyles'
import type { Admission } from '../useAdmission'
import { PersonAvatar } from './PersonAvatar'

/** Teachers: the "Waiting to join" list at the top of the People panel. */
export function WaitingList({ admission }: { admission: Admission }) {
  const { waiting, admit, admitAll, deny, busy } = admission
  if (!waiting.length) return null
  return (
    <section
      aria-labelledby="waiting-title"
      className="grid gap-2 rounded-xl bg-warning-bg p-3 ring-1 ring-marigold/60"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="waiting-title" className={panelStyles.sectionTitle}>
          Waiting to join ({waiting.length})
        </h3>
        {waiting.length > 1 ? (
          <button
            type="button"
            className={panelStyles.btnAccent}
            disabled={busy === 'admit-all'}
            onClick={admitAll}
          >
            Admit all
          </button>
        ) : null}
      </div>
      <ul className={panelStyles.list}>
        {waiting.map((p) => (
          <li key={p.peerId} className="grid gap-2 py-1">
            <div className="flex min-w-0 items-center gap-2">
              <PersonAvatar name={p.name} />
              <span className="min-w-0 flex-1 font-medium break-words">{p.name}</span>
            </div>
            <span className="flex gap-2 pl-10">
              <button
                type="button"
                className={panelStyles.btnAccent}
                disabled={busy === `admit-${p.peerId}` || busy === 'admit-all'}
                onClick={() => admit(p)}
                aria-label={`Admit ${p.name}`}
              >
                Admit
              </button>
              <button
                type="button"
                className={panelStyles.btn}
                disabled={busy === `deny-${p.peerId}` || busy === 'admit-all'}
                onClick={() => deny(p)}
                aria-label={`Deny ${p.name}`}
              >
                Deny
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
