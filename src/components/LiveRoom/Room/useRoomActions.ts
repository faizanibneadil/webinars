'use client'

import { type MutableRefObject, useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'

import type { ClassBoard } from '../ClassBoard/useClassBoard'
import { type Person, connectionsOf } from '../people'
import type { EndReason } from '../phases'
import { errorText } from '../roomUtils'
import { tryBroadcast } from '../tryBroadcast'
import type { RoomClass } from '../types'
import { MSG_CLASS_ENDED } from '../types'
import type { Admission } from '../useAdmission'
import type { Meeting } from '../useMeeting'
import type { ToastFn } from './Toasts'
import { warnIfNotRecording } from './warnIfNotRecording'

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
  leavingRef,
  admission,
}: {
  meeting: Meeting
  room: RoomClass
  mock: boolean
  me: { audio: boolean; video: boolean; screen: boolean }
  board: ClassBoard
  toast: ToastFn
  onExit: (reason: EndReason) => void
  endedRef: MutableRefObject<boolean>
  leavingRef: MutableRefObject<boolean>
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
  // The stage shows one main thing: a shared screen or the whiteboard. Starting one stops
  // the other (a co-host's share stops on their side: useShareYieldsToBoard).
  const toggleScreen = () =>
    run('screen', async () => {
      if (me.screen) return meeting.self.disableScreenShare()
      await meeting.self.enableScreenShare()
      board.setOpen(false)
    })
  const toggleBoard = () =>
    run('board', async () => {
      if (!board.open && me.screen) await meeting.self.disableScreenShare()
      board.setOpen(!board.open)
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
      toast(action === 'start' ? 'Recording is starting.' : 'Recording is stopping.')
      if (action === 'start') warnIfNotRecording(meeting, toast)
    })

  const raiseHand = () => run('hand', () => meeting.stage.requestAccess())
  const lowerHand = () => run('hand', () => meeting.stage.cancelRequestAccess())
  const leaveStage = () =>
    run('hand', async () => {
      leavingRef.current = true
      await meeting.stage.leave()
    })

  /** Teacher: let a raised hand speak. On stage a student has the mic only. */
  const allow = (who: { userId: string }) =>
    run(`allow-${who.userId}`, () => meeting.stage.grantAccess([who.userId]))
  const decline = (userId: string) =>
    run(`allow-${userId}`, () => meeting.stage.denyAccess([userId]))
  const removeFromStage = (p: Person) =>
    run(`stage-${p.userId}`, () => meeting.stage.kick([p.userId]))
  const muteMic = (p: Person) =>
    run(`mute-${p.peerId}`, () =>
      Promise.all(
        connectionsOf(meeting, p)
          .filter((c) => c.audioEnabled)
          .map((c) => c.disableAudio()),
      ),
    )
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
      await Promise.allSettled(connectionsOf(meeting, p).map((c) => c.kick()))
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
      await tryBroadcast(meeting, MSG_CLASS_ENDED, { at: Date.now() })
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
    removeFromClass,
    leave,
    endClass,
  }
}
