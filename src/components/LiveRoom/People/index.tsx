'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import { panelStyles } from '../panelStyles'
import type { Person } from '../people'
import type { StageAllowance } from '../types'
import { useMeetingObject, useRoster } from '../useMeeting'
import { AllowControls } from './AllowControls'
import type { Who } from './allowance'
import { PersonRow } from './PersonRow'
import { StageControls } from './StageControls'
import { WindowedList } from './WindowedList'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={panelStyles.section}>
      <h3 className={panelStyles.sectionTitle}>{title}</h3>
      {children}
    </section>
  )
}

/**
 * Everyone in the class: teachers, raised hands, on stage, watching (each sorted by name).
 * Reads the roster only while it is mounted (the panel is open); long lists are windowed.
 */
export function PeoplePanel({
  presenter,
  waiting,
  allowances,
  busy,
  onAllow,
  onDecline,
  onRemoveFromStage,
  onMute,
  onStopCam,
  onRemoveFromClass,
}: {
  presenter: boolean
  /** Teachers: the "Waiting to join" section, shown first */
  waiting?: React.ReactNode
  allowances: Record<string, StageAllowance>
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
  onRemoveFromStage: (p: Person) => void
  onMute: (p: Person) => void
  onStopCam: (p: Person) => void
  onRemoveFromClass?: (p: Person) => void
}) {
  const people = useRoster(useMeetingObject())
  // "Remove" asks once more before it acts (a second tap within 5 s)
  const [confirming, setConfirming] = useState<string | null>(null)
  useEffect(() => {
    if (!confirming) return
    const t = window.setTimeout(() => setConfirming(null), 5000)
    return () => window.clearTimeout(t)
  }, [confirming])

  // A stable handler, so memoised rows don't re-render when the panel does
  const removeRef = useRef(onRemoveFromClass)
  const confirmingRef = useRef(confirming)
  useEffect(() => {
    removeRef.current = onRemoveFromClass
    confirmingRef.current = confirming
  })
  const onRemove = useCallback((p: Person) => {
    if (confirmingRef.current !== p.peerId) return setConfirming(p.peerId)
    setConfirming(null)
    removeRef.current?.(p)
  }, [])

  const teachers: Person[] = []
  const onStage: Person[] = []
  const hands: Person[] = []
  const watching: Person[] = []
  for (const p of people) {
    if (p.presenter) teachers.push(p)
    else if (p.onStage) onStage.push(p)
    else if (p.stage === 'REQUESTED_TO_JOIN_STAGE') hands.push(p)
    else watching.push(p)
  }

  const row = (p: Person, extra?: React.ReactNode) => (
    <PersonRow
      key={p.userId}
      p={p}
      canRemove={presenter && Boolean(onRemoveFromClass) && !p.presenter && !p.isSelf}
      confirming={confirming === p.peerId}
      removing={busy === `remove-${p.peerId}`}
      onRemove={onRemove}
    >
      {extra}
    </PersonRow>
  )

  return (
    <div className={`${panelStyles.scroll} grid content-start gap-5`}>
      {waiting}
      <Section title="Teachers">
        <ul className={panelStyles.list}>{teachers.map((p) => row(p))}</ul>
      </Section>
      {hands.length ? (
        <Section title="Raised hands">
          <ul className={panelStyles.list}>
            {hands.map((p) =>
              row(
                p,
                presenter ? (
                  <AllowControls
                    who={p}
                    busy={busy === `allow-${p.userId}`}
                    onAllow={onAllow}
                    onDecline={onDecline}
                  />
                ) : null,
              ),
            )}
          </ul>
        </Section>
      ) : null}
      <Section title="On stage">
        {onStage.length ? (
          <ul className={panelStyles.list}>
            {onStage.map((p) =>
              row(
                p,
                presenter && !p.isSelf ? (
                  <StageControls
                    p={p}
                    allowance={allowances[p.userId]}
                    busy={busy}
                    onAllow={onAllow}
                    onMute={onMute}
                    onStopCam={onStopCam}
                    onRemoveFromStage={onRemoveFromStage}
                  />
                ) : null,
              ),
            )}
          </ul>
        ) : (
          <p className={panelStyles.note}>No students on stage.</p>
        )}
      </Section>
      <Section title={`Watching (${watching.length})`}>
        {watching.length ? (
          <WindowedList items={watching} render={(p) => row(p)} />
        ) : (
          <p className={panelStyles.note}>No one else yet.</p>
        )}
      </Section>
    </div>
  )
}
