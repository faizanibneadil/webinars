'use client'

import { type Dispatch, type MutableRefObject, type SetStateAction, useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'

import type { Person } from '../people'
import type { EndReason } from '../phases'
import { errorText } from '../roomUtils'
import type { RoomClass, StageAllowance } from '../types'
import { MSG_CLASS_ENDED, MSG_STAGE_ALLOW } from '../types'
import type { Admission } from '../useAdmission'
import { type BoardState, type Meeting, presenterPeerIds } from '../useMeeting'
import type { ToastFn } from './Toasts'

/**
 * Everything a button in the room does. Each action marks itself busy (by key) while it
 * runs, so its button is disabled, and shows a toast when it fails.
 */
export function useRoomActions({
  meeting,
  room,
  mock,
  me,
  board,
  toast,
  onExit,
  endedRef,
  requestedAtRef,
  leavingRef,
  setAllowances,
  admission,
}: {
  meeting: Meeting
  room: RoomClass
  mock: boolean
  me: { audio: boolean; video: boolean; screen: boolean }
  board: BoardState
  toast: ToastFn
  onExit: (reason: EndReason) => void
  endedRef: MutableRefObject<boolean>
  requestedAtRef: MutableRefObject<number>
  leavingRef: MutableRefObject<boolean>
  setAllowances: Dispatch<SetStateAction<Record<string, StageAllowance>>>
  admission: Admission
}) {
  const { live: liveActions } = useServerActions()
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    try {
      await fn()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggleMic = () =>
    run('mic', () => (me.audio ? meeting.self.disableAudio() : meeting.self.enableAudio()))
  const toggleCam = () =>
    run('cam', () => (me.video ? meeting.self.disableVideo() : meeting.self.enableVideo()))
  const toggleScreen = () =>
    run('screen', () =>
      me.screen ? meeting.self.disableScreenShare() : meeting.self.enableScreenShare(),
    )
  const toggleBoard = () =>
    run('board', async () => {
      const plugin = board.plugin
      if (!plugin) return
      if (plugin.active) await plugin.deactivate()
      else await plugin.activate()
    })
  const toggleRecording = () =>
    run('rec', async () => {
      const recState = String(meeting.recording?.recordingState ?? 'IDLE')
      const action = recState === 'IDLE' ? 'start' : 'stop'
      if (mock) {
        if (action === 'start') await meeting.recording.start()
        else await meeting.recording.stop()
        return
      }
      await unwrap(liveActions.setRecording(room.id, action))
      toast(action === 'start' ? 'Recording is starting.' : 'Recording stopped.')
    })

  const raiseHand = () =>
    run('hand', () => {
      requestedAtRef.current = Date.now()
      return meeting.stage.requestAccess()
    })
  const lowerHand = () => run('hand', () => meeting.stage.cancelRequestAccess())
  const leaveStage = () =>
    run('hand', async () => {
      leavingRef.current = true
      await meeting.stage.leave()
    })

  /** Teacher: allow a student on stage with mic, camera or both. */
  const allow = (who: { userId: string; peerId: string }, a: StageAllowance) =>
    run(`allow-${who.userId}`, async () => {
      setAllowances((m) => ({ ...m, [who.userId]: a }))
      // Sent to the student (who acts on it) and the other teachers (who keep their list in
      // step) only, not to the whole class
      await meeting.participants
        .broadcastMessage(
          MSG_STAGE_ALLOW,
          { userId: who.userId, ...a },
          { participantIds: [who.peerId, ...presenterPeerIds(meeting)] },
        )
        .catch((): undefined => undefined)
      const p = meeting.participants.joined.get(who.peerId)
      if (p && String(p.stageStatus) === 'ON_STAGE') {
        // Already on stage: only the allowance changes; turn off what is no longer allowed
        if (!a.audio && p.audioEnabled) await p.disableAudio()
        if (!a.video && p.videoEnabled) await p.disableVideo()
        return
      }
      await meeting.stage.grantAccess([who.userId])
    })
  const decline = (userId: string) =>
    run(`allow-${userId}`, () => meeting.stage.denyAccess([userId]))
  const removeFromStage = (p: Person) =>
    run(`stage-${p.userId}`, () => meeting.stage.kick([p.userId]))
  const muteMic = (p: Person) => run(`mute-${p.peerId}`, async () => p.remote?.disableAudio())
  const stopCam = (p: Person) => run(`cam-${p.peerId}`, async () => p.remote?.disableVideo())
  /** Teacher: remove a student from the class. The server keeps them out until let back in. */
  const removeFromClass = (p: Person) =>
    run(`remove-${p.peerId}`, async () => {
      if (!mock) {
        if (!p.appUserId) throw new Error('Could not identify this student. Try again.')
        await unwrap(liveActions.setStudentRemoval(room.id, p.appUserId))
      }
      // Not let back in automatically if they come back to the waiting room
      admission.forget({ appUserId: p.appUserId, userId: p.userId })
      // The server already took them out; kick here too so it shows at once
      await p.remote?.kick().catch((): undefined => undefined)
      toast(`${p.name} was removed from the class. Let them back in from the class page.`)
    })

  const leave = () =>
    run('leave', async () => {
      await meeting.leave()
      onExit('left')
    })

  const endClass = () =>
    run('end', async () => {
      if (!mock) await unwrap(liveActions.end(room.id))
      endedRef.current = true
      await meeting.participants
        .broadcastMessage(MSG_CLASS_ENDED, { at: Date.now() })
        .catch((): undefined => undefined)
      // No kickAll here: the server's /end closes the meeting, which removes everyone
      await meeting.leave().catch((): undefined => undefined)
      onExit('ended')
    })

  return {
    busy,
    toggleMic,
    toggleCam,
    toggleScreen,
    toggleBoard,
    toggleRecording,
    raiseHand,
    lowerHand,
    leaveStage,
    allow,
    decline,
    removeFromStage,
    muteMic,
    stopCam,
    removeFromClass,
    leave,
    endClass,
  }
}
