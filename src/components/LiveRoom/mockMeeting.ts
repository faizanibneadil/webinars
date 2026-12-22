/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-this-alias */
// Development-only stand-in for a RealtimeKit meeting (Web Core SDK v2).
//
// It implements the small part of the SDK surface the live room uses, with the same method
// and event names, so the room UI can be tried without RealtimeKit credentials:
//   /live/<id>?mock=1   (only with `pnpm dev`; production builds ignore ?mock)
//
// Fake people use canvas video. A few helpers are exposed on window.__mockRoom for testing:
//   raiseHand(name?), chat(name, text), reconnect(), drop(), endClass(), toggleWhiteboard(),
//   shareScreen(), grant(), deny(), kickMe(),
//   moveBubble(x, y, slot?), stageImage(url)  the teacher moves a camera bubble ('host' or
//                           'coHost', default 'host') / picks an image
//   coHostJoins(video?)     a co-host teacher joins (student view)
//   camera(name, on?)       someone's camera on / off
//   addMany(n, spreadMs?)   n students join (spread over spreadMs, like a join wave)
//   removeMany(n)           n students leave
//   chatBurst(n, everyMs?)  n chat messages from students
//   speakerChurn(n, everyMs?) n activeSpeaker events across the people on stage
//   score(n)                your upload quality (mediaScoreUpdate, 0-10)
//   plugDevice()            a new camera appears (deviceListUpdate)
//   mic(name, on?)          someone's mic on / off (remote audio track)
//   sent                    broadcast messages sent by you, with their targets
//   Waiting room (teacher view):
//   waitlist(name?, appUserId?)  a student starts waiting to be let in
//   waitlistMany(n)         n students start waiting
//   Waiting room (student view): you start in the waiting room; the simulated teacher lets
//   you in after 3 s (0.6 s when you were already let in this tab session), unless
//   window.__mockStayWaiting is true. admitMe(), denyMe() answer at once.
//   Whiteboard: toggleWhiteboard() (opened by the teacher), studentOpensBoard()

import type { RoomRole } from './types'
import { MSG_CLASS_ENDED, MSG_STAGE_STATE, MSG_STAGE_SYNC, WHITEBOARD_PLUGIN_ID } from './types'

type Handler = (...args: any[]) => void

class Emitter {
  private handlers = new Map<string, Set<Handler>>()
  on(event: string, fn: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set())
    this.handlers.get(event)!.add(fn)
    return this
  }
  off(event: string, fn: Handler) {
    this.handlers.get(event)?.delete(fn)
    return this
  }
  emit(event: string, ...args: any[]) {
    this.handlers.get(event)?.forEach((fn) => fn(...args))
    return true
  }
}

class MockMap<T extends { id: string }> extends Emitter {
  private items = new Map<string, T>()
  get(id: string) {
    return this.items.get(id)
  }
  toArray() {
    return [...this.items.values()]
  }
  get size() {
    return this.items.size
  }
  add(item: T, event = 'participantJoined') {
    this.items.set(item.id, item)
    this.emit(event, item)
    return this
  }
  delete(id: string, event = 'participantLeft') {
    const item = this.items.get(id)
    this.items.delete(id)
    if (item) this.emit(event, item)
    return true
  }
}

const palette = ['#1f7a5a', '#7a4b1f', '#3b4f9a', '#8a2f5b', '#2f6f8a']

/**
 * A video track that paints a coloured card with the person's name. `selfView` paints it
 * flipped, because the room mirrors your own camera (like a real mirror), so the name
 * still reads the right way round on your own tile.
 */
const canvasTrack = (
  label: string,
  color: string,
  screen = false,
  selfView = false,
): MediaStreamTrack | null => {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = screen ? 1280 : 640
  canvas.height = screen ? 720 : 360
  const ctx = canvas.getContext('2d')
  if (!ctx || !('captureStream' in canvas)) return null
  let t = 0
  const draw = () => {
    t += 1
    ctx.fillStyle = color
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.font = `600 ${screen ? 48 : 34}px sans-serif`
    if (selfView) ctx.setTransform(-1, 0, 0, 1, canvas.width, 0)
    ctx.fillText(screen ? `${label}: shared screen` : label, 32, canvas.height / 2)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#ffc83d'
    ctx.fillRect((t * 4) % canvas.width, canvas.height - 18, 80, 8)
  }
  draw()
  const timer = window.setInterval(draw, 100)
  const track = (canvas as any).captureStream(10).getVideoTracks()[0] as MediaStreamTrack
  track.addEventListener('ended', () => window.clearInterval(timer))
  return track
}

/**
 * A live, silent audio track (Web Audio), standing in for a remote mic. Silent so a dev room
 * does not beep; tests check that the room plays it (an <audio> element per track).
 */
let toneCtx: AudioContext | null = null
const toneTrack = (): MediaStreamTrack | null => {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null
  try {
    if (!toneCtx) toneCtx = new AudioContext()
    const osc = toneCtx.createOscillator()
    const gain = toneCtx.createGain()
    gain.gain.value = 0
    const dest = toneCtx.createMediaStreamDestination()
    osc.connect(gain).connect(dest)
    osc.start()
    const track = dest.stream.getAudioTracks()[0]
    track.addEventListener('ended', () => osc.stop())
    return track
  } catch {
    return null
  }
}

/** Elements registered with register*VideoElement, kept playing the current track (like the SDK). */
class VideoBinding {
  private els = new Set<HTMLVideoElement>()
  constructor(private track: () => MediaStreamTrack | null) {}
  add(el: HTMLVideoElement) {
    this.els.add(el)
    this.bind(el)
  }
  remove(el?: HTMLVideoElement) {
    if (!el || !this.els.delete(el)) return
    el.srcObject = null
  }
  refresh() {
    this.els.forEach((el) => this.bind(el))
  }
  private bind(el: HTMLVideoElement) {
    const t = this.track()
    const cur = (el.srcObject as MediaStream | null)?.getVideoTracks()[0]
    if (cur === t) return
    el.srcObject = t ? new MediaStream([t]) : null
    if (t) el.play().catch((): undefined => undefined)
  }
}

class MockParticipant extends Emitter {
  id: string
  userId: string
  customParticipantId: string
  name: string
  presetName: string
  picture = ''
  isHost = false
  audioEnabled = false
  videoEnabled = false
  screenShareEnabled = false
  videoTrack: MediaStreamTrack | null = null
  audioTrack: MediaStreamTrack | null = null
  screenShareTracks: { video: MediaStreamTrack | null; audio: MediaStreamTrack | null } = {
    video: null,
    audio: null,
  }
  private _stage: string
  private videoEls = new VideoBinding(() => (this.videoEnabled ? this.videoTrack : null))
  private screenEls = new VideoBinding(() =>
    this.screenShareEnabled ? this.screenShareTracks.video : null,
  )
  constructor(
    private room: MockMeeting,
    opts: {
      id: string
      name: string
      presenter?: boolean
      video?: boolean
      audio?: boolean
      userId?: string
      appUserId?: string
    },
  ) {
    super()
    this.id = opts.id
    this.userId = opts.userId ?? `u-${opts.id}`
    this.customParticipantId = opts.appUserId ?? String(1000 + Number(opts.id.replace(/\D/g, '')))
    this.name = opts.name
    this.presetName = opts.presenter ? 'webinar_presenter' : 'webinar_viewer'
    this._stage = opts.presenter ? 'ON_STAGE' : 'OFF_STAGE'
    if (opts.video) this.setVideo(true)
    if (opts.audio) {
      this.audioEnabled = true
      this.audioTrack = toneTrack()
    }
  }
  get stageStatus() {
    return this._stage
  }
  setStageStatus(s: string) {
    this._stage = s
    this.room.participants.joined.emit('stageStatusUpdate', this)
    this.room.syncActive()
  }
  setVideo(on: boolean) {
    this.videoTrack?.stop()
    this.videoEnabled = on
    this.videoTrack = on
      ? canvasTrack(this.name, palette[Number(this.id.replace(/\D/g, '')) % palette.length])
      : null
    this.videoEls?.refresh()
    this.room?.participants?.joined.emit('videoUpdate', this, { videoEnabled: on })
  }
  setScreen(on: boolean) {
    this.screenShareTracks.video?.stop()
    this.screenShareEnabled = on
    this.screenShareTracks = {
      video: on ? canvasTrack(this.name, '#203a6a', true) : null,
      audio: null,
    }
    this.screenEls.refresh()
    this.room.participants.joined.emit('screenShareUpdate', this, { screenShareEnabled: on })
  }
  registerVideoElement(el: HTMLVideoElement) {
    this.videoEls.add(el)
  }
  deregisterVideoElement(el?: HTMLVideoElement) {
    this.videoEls.remove(el)
  }
  registerScreenshareVideoElement(el: HTMLVideoElement) {
    this.screenEls.add(el)
  }
  deregisterScreenshareVideoElement(el: HTMLVideoElement) {
    this.screenEls.remove(el)
  }
  setAudio(on: boolean) {
    this.audioEnabled = on
    // Like the SDK: the consumer's track stays while the mic is paused
    if (on && !this.audioTrack) this.audioTrack = toneTrack()
    this.room.participants.joined.emit('audioUpdate', this, {
      audioEnabled: on,
      audioTrack: this.audioTrack,
    })
  }
  async disableAudio() {
    this.setAudio(false)
  }
  async disableVideo() {
    this.setVideo(false)
  }
  async disableScreenShare() {
    this.setScreen(false)
  }
  async kick() {
    this.room.participants.joined.delete(this.id)
    this.room.syncActive()
  }
}

class MockSelf extends Emitter {
  id = 'self'
  userId: string
  customParticipantId: string
  name: string
  presetName: string
  roomJoined = false
  roomState = 'init'
  waitlistStatus = 'none'
  audioEnabled = false
  videoEnabled = false
  screenShareEnabled = false
  audioTrack: MediaStreamTrack | null = null
  videoTrack: MediaStreamTrack | null = null
  screenShareTracks: { video: MediaStreamTrack | null; audio: MediaStreamTrack | null } = {
    video: null,
    audio: null,
  }
  _stage: string
  private videoEls = new VideoBinding(() => (this.videoEnabled ? this.videoTrack : null))
  private screenEls = new VideoBinding(() =>
    this.screenShareEnabled ? this.screenShareTracks.video : null,
  )
  extraDevices: { deviceId: string; kind: string; label: string; groupId: string }[] = []
  constructor(
    private room: MockMeeting,
    name: string,
    role: RoomRole,
    appUserId: number | undefined,
  ) {
    super()
    this.name = name
    this.userId = 'u-self'
    this.customParticipantId = String(appUserId ?? 999)
    this.presetName = role === 'presenter' ? 'webinar_presenter' : 'webinar_viewer'
    this._stage = role === 'presenter' ? 'ON_STAGE' : 'OFF_STAGE'
  }
  get peerId() {
    return this.id
  }
  get stageStatus() {
    return this._stage
  }
  private canProduce() {
    return this._stage === 'ON_STAGE'
  }
  async enableAudio() {
    if (!this.canProduce()) throw new Error('Not on stage')
    this.audioEnabled = true
    this.emit('audioUpdate', { audioEnabled: true })
  }
  async disableAudio() {
    this.audioEnabled = false
    this.emit('audioUpdate', { audioEnabled: false })
  }
  async enableVideo() {
    if (!this.canProduce()) throw new Error('Not on stage')
    if (this.videoEnabled) return
    this.videoEnabled = true
    this.videoTrack = canvasTrack(`${this.name} (you)`, '#24553f', false, true)
    this.videoEls.refresh()
    this.emit('videoUpdate', { videoEnabled: true, videoTrack: this.videoTrack })
  }
  async disableVideo() {
    this.videoTrack?.stop()
    this.videoEnabled = false
    this.videoTrack = null
    this.videoEls.refresh()
    this.emit('videoUpdate', { videoEnabled: false })
  }
  async enableScreenShare() {
    this.screenShareEnabled = true
    this.screenShareTracks = { video: canvasTrack(this.name, '#203a6a', true), audio: null }
    this.screenEls.refresh()
    this.emit('screenShareUpdate', { screenShareEnabled: true })
  }
  async disableScreenShare() {
    this.screenShareTracks.video?.stop()
    this.screenShareEnabled = false
    this.screenShareTracks = { video: null, audio: null }
    this.screenEls.refresh()
    this.emit('screenShareUpdate', { screenShareEnabled: false })
  }
  /** isPreview: a local preview (the lobby, your own tile) */
  registerVideoElement(el: HTMLVideoElement, _isPreview?: boolean) {
    this.videoEls.add(el)
  }
  deregisterVideoElement(el?: HTMLVideoElement, _isPreview?: boolean) {
    this.videoEls.remove(el)
  }
  registerScreenshareVideoElement(el: HTMLVideoElement) {
    this.screenEls.add(el)
  }
  deregisterScreenshareVideoElement(el: HTMLVideoElement) {
    this.screenEls.remove(el)
  }
  async getAudioDevices() {
    return [{ deviceId: 'mic-1', kind: 'audioinput', label: 'Mock microphone', groupId: '' }]
  }
  async getVideoDevices() {
    return [
      { deviceId: 'cam-1', kind: 'videoinput', label: 'Mock camera', groupId: '' },
      ...this.extraDevices,
    ]
  }
  async getSpeakerDevices() {
    return [{ deviceId: 'spk-1', kind: 'audiooutput', label: 'Mock speaker', groupId: '' }]
  }
  getCurrentDevices() {
    return {
      audio: { deviceId: 'mic-1' },
      video: { deviceId: 'cam-1' },
      speaker: { deviceId: 'spk-1' },
    }
  }
  async setDevice() {}
  async playAudio() {}
  /** The SDK's producers (senders); the mock sends nothing */
  get producers(): unknown[] {
    return []
  }
  setStage(s: string) {
    this._stage = s
    if (s !== 'ON_STAGE') {
      void this.disableAudio()
      void this.disableVideo()
    }
    this.room.stage.emit('stageStatusUpdate', s)
  }
}

class MockPlugin extends Emitter {
  id: string
  name = 'Whiteboard'
  icon = ''
  active = false
  enabledBy = ''
  component: HTMLElement | null
  permissions: { canActivate: boolean; canDeactivate: boolean }
  constructor(
    private room: MockMeeting,
    presenter: boolean,
  ) {
    super()
    this.id = `mock-meeting:${WHITEBOARD_PLUGIN_ID}`
    this.permissions = { canActivate: presenter, canDeactivate: presenter }
    this.component = null
    if (typeof document !== 'undefined') {
      const el = document.createElement('div')
      el.className =
        'grid h-full place-items-center bg-[linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] bg-size-[32px_32px] p-8 text-center text-text-muted'
      el.textContent =
        'Whiteboard (simulated). The real board loads from Cloudflare in a live class.'
      this.component = el
    }
  }
  setActive(on: boolean, by = '') {
    this.active = on
    this.enabledBy = on ? by : ''
    if (on) this.room.plugins.active.add(this as any, 'pluginAdded')
    else this.room.plugins.active.delete(this.id, 'pluginDeleted')
    this.room.plugins.all.emit('stateUpdate', this, { active: on, pluginId: this.id })
  }
  async activate() {
    if (this.permissions.canActivate) this.setActive(true, this.room.self.id)
  }
  async deactivate() {
    if (this.permissions.canDeactivate) this.setActive(false)
  }
}

export class MockMeeting {
  self: MockSelf
  participants: Emitter & {
    joined: MockMap<MockParticipant>
    active: MockMap<MockParticipant>
    waitlisted: MockMap<MockParticipant>
    acceptWaitingRoomRequest: (id: string) => void
    acceptAllWaitingRoomRequest: (ids: string[]) => Promise<void>
    rejectWaitingRoomRequest: (id: string) => Promise<void>
    viewMode: string
    currentPage: number
    lastActiveSpeaker: string
    maxActiveParticipantsCount: number
    readonly pageCount: number
    setViewMode: (mode: string) => Promise<void>
    setPage: (page: number) => Promise<void>
    setMaxActiveParticipantsCount: (n: number) => void
    broadcastMessage: (type: string, payload: any, target?: any) => Promise<void>
    kickAll: () => Promise<void>
  }
  /** Names let in / turned away from the waiting room (for tests) */
  admittedLog: string[] = []
  deniedLog: string[] = []
  /** Broadcasts you sent, with their targets (for tests) */
  sent: { type: string; payload: any; target?: any }[] = []
  stage: Emitter & Record<string, any>
  chat: Emitter & { messages: any[]; sendTextMessage: (t: string) => Promise<void> }
  recording: Emitter & {
    recordingState: string
    start: () => Promise<void>
    stop: () => Promise<void>
  }
  plugins: { all: MockMap<any>; active: MockMap<any> }
  meta: Emitter & {
    socketState: { state: string }
    meetingStartedTimestamp: Date
    meetingId: string
    sessionId: string
  }
  /** The class host's app user id: the simulated teacher (student view) */
  hostId: number | null
  /** The simulated teacher's stage (student view), sent when you ask for it */
  stageState: StageMessage
  private requests: { displayName: string; userId: string; peerId: string }[] = []
  private timers: number[] = []
  nextId = 10

  constructor(
    private role: RoomRole,
    myName: string,
    opts: MockOptions = {},
  ) {
    const room = this
    this.hostId = opts.hostId ?? null
    this.stageState = {
      hostX: 0,
      hostY: 100,
      coHostX: 100,
      coHostY: 100,
      image: opts.stageImage ?? '',
    }
    this.self = new MockSelf(this, myName, role, opts.appUserId)

    const joined = new MockMap<MockParticipant>()
    const active = new MockMap<MockParticipant>()
    const waitlisted = new MockMap<MockParticipant>()
    const parts = new Emitter() as any
    parts.joined = joined
    parts.active = active
    parts.waitlisted = waitlisted
    const admitOne = (id: string) => {
      const p = waitlisted.get(id) ?? waitlisted.toArray().find((x) => x.userId === id)
      if (!p) return
      waitlisted.delete(p.id)
      room.admittedLog.push(p.name)
      joined.add(p)
    }
    parts.acceptWaitingRoomRequest = (id: string) => {
      if (!room.self.roomJoined)
        throw new Error('Can`t accept waiting room request without joining room')
      admitOne(id)
    }
    parts.acceptAllWaitingRoomRequest = async (ids: string[]) => ids.forEach(admitOne)
    parts.rejectWaitingRoomRequest = async (id: string) => {
      const p = waitlisted.get(id) ?? waitlisted.toArray().find((x) => x.userId === id)
      if (!p) return
      room.deniedLog.push(p.name)
      waitlisted.delete(p.id)
    }
    parts.viewMode = 'ACTIVE_GRID'
    parts.currentPage = 1
    parts.lastActiveSpeaker = ''
    parts.maxActiveParticipantsCount = 9
    Object.defineProperty(parts, 'pageCount', {
      get: () => Math.max(1, Math.ceil(joined.size / parts.maxActiveParticipantsCount)),
    })
    const pageEvent = (name: string) =>
      parts.emit(name, {
        viewMode: parts.viewMode,
        currentPage: parts.currentPage,
        pageCount: parts.pageCount,
      })
    parts.setViewMode = async (mode: string) => {
      parts.viewMode = mode
      parts.currentPage = 1
      pageEvent('viewModeChanged')
    }
    parts.setPage = async (page: number) => {
      parts.currentPage = Math.min(Math.max(1, page), parts.pageCount)
      pageEvent('pageChanged')
    }
    parts.setMaxActiveParticipantsCount = (n: number) => {
      parts.maxActiveParticipantsCount = n
      room.syncActive()
    }
    this.participants = Object.assign(parts, {
      broadcastMessage: async (type: string, payload: any, target?: any) => {
        // Recorded for tests; only the simulated teacher answers "where is the stage"
        room.sent.push({ type, payload, target })
        if (room.sent.length > 200) room.sent.shift()
        if (type === MSG_STAGE_SYNC && room.role !== 'presenter') {
          room.later(300, () => room.teacherStage({ ...room.stageState, part: '' }))
        }
      },
      kickAll: async () => {
        joined.toArray().forEach((p) => joined.delete(p.id))
      },
    })

    const stage = new Emitter() as any
    stage.getAccessRequests = () => ({ stageRequests: [...room.requests] })
    Object.defineProperty(stage, 'status', { get: () => room.self.stageStatus })
    stage.requestAccess = async () => {
      room.self.setStage('REQUESTED_TO_JOIN_STAGE')
      // The simulated teacher answers after 2.5 s: mic only
      room.later(2500, () => room.grantSelf())
    }
    stage.cancelRequestAccess = async () => room.self.setStage('OFF_STAGE')
    stage.grantAccess = async (userIds: string[]) => {
      for (const uid of userIds) {
        room.requests = room.requests.filter((r) => r.userId !== uid)
        const p = joined.toArray().find((x) => x.userId === uid)
        if (p) {
          p.setStageStatus('ON_STAGE')
          room.later(600, () => p.setAudio(true))
        }
      }
      stage.emit('stageAccessRequestUpdate', room.requests)
    }
    stage.denyAccess = async (userIds: string[]) => {
      room.requests = room.requests.filter((r) => !userIds.includes(r.userId))
      for (const uid of userIds)
        joined
          .toArray()
          .find((x) => x.userId === uid)
          ?.setStageStatus('OFF_STAGE')
      stage.emit('stageAccessRequestUpdate', room.requests)
    }
    stage.join = async () => room.self.setStage('ON_STAGE')
    stage.leave = async () => room.self.setStage('OFF_STAGE')
    stage.kick = async (userIds: string[]) => {
      for (const uid of userIds) {
        const p = joined.toArray().find((x) => x.userId === uid)
        if (p) {
          p.setAudio(false)
          p.setVideo(false)
          p.setStageStatus('OFF_STAGE')
        }
      }
    }
    this.stage = stage

    const chat = new Emitter() as any
    chat.messages = []
    chat.sendTextMessage = async (text: string) =>
      room.addChat(room.self.name, room.self.userId, text)
    this.chat = chat

    const recording = new Emitter() as any
    recording.recordingState = 'IDLE'
    recording.start = async () => {
      recording.recordingState = 'STARTING'
      recording.emit('recordingUpdate', 'STARTING')
      room.later(1200, () => {
        recording.recordingState = 'RECORDING'
        recording.emit('recordingUpdate', 'RECORDING')
      })
    }
    recording.stop = async () => {
      recording.recordingState = 'IDLE'
      recording.emit('recordingUpdate', 'IDLE')
    }
    this.recording = recording

    this.plugins = { all: new MockMap(), active: new MockMap() }
    const board = new MockPlugin(this, role === 'presenter')
    this.plugins.all.add(board as any, 'pluginAdded')

    this.meta = Object.assign(new Emitter(), {
      socketState: { state: 'connected' },
      meetingStartedTimestamp: new Date(Date.now() - 4 * 60_000),
      meetingId: 'mock-meeting',
      sessionId: 'mock-session',
    })

    void opts
  }

  /** The SDK's `active` map: the people on stage, up to maxActiveParticipantsCount. */
  syncActive() {
    const { joined, active, maxActiveParticipantsCount: max } = this.participants
    const want = joined
      .toArray()
      .filter((p) => p.presetName.startsWith('webinar_presenter') || p.stageStatus === 'ON_STAGE')
      .slice(0, max)
    const ids = new Set(want.map((p) => p.id))
    for (const p of active.toArray()) if (!ids.has(p.id)) active.delete(p.id)
    for (const p of want) if (!active.get(p.id)) active.add(p)
  }

  later(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, ms))
  }

  addChat(displayName: string, userId: string, message: string) {
    const msg = {
      id: `m${Date.now()}${Math.random()}`,
      type: 'text',
      displayName,
      userId,
      message,
      time: new Date(),
      timeMs: Date.now(),
    }
    this.chat.messages = [...this.chat.messages, msg]
    this.chat.emit('chatUpdate', { action: 'add', message: msg, messages: this.chat.messages })
  }

  addPerson(
    name: string,
    opts: { presenter?: boolean; video?: boolean; audio?: boolean; appUserId?: string } = {},
  ) {
    const p = new MockParticipant(this, { id: `p${this.nextId++}`, name, ...opts })
    this.participants.joined.add(p)
    if (opts.presenter) this.syncActive()
    return p
  }

  teacherPeerId() {
    return (
      this.participants.joined.toArray().find((p) => p.presetName === 'webinar_presenter')?.id ??
      'none'
    )
  }

  /** The simulated teacher shares where the bubble is and which image an empty stage shows */
  teacherStage(state: StageMessage) {
    this.stageState = state
    this.participants.emit('broadcastedMessage', {
      type: MSG_STAGE_STATE,
      payload: state,
      peerId: this.teacherPeerId(),
      timestamp: Date.now(),
    })
  }

  private grantSelf() {
    if (this.self.stageStatus === 'REQUESTED_TO_JOIN_STAGE') {
      this.stage.emit('stageRequestApproved')
      this.self.setStage('ACCEPTED_TO_JOIN_STAGE')
    }
  }

  async join() {
    if (this.role !== 'presenter' && this.self.waitlistStatus !== 'accepted') {
      // Students start in the waiting room; the simulated teacher lets them in
      this.self.waitlistStatus = 'waiting'
      this.self.roomState = 'waitlisted'
      this.self.emit('waitlisted')
      this.exposeWaiting()
      const key = 'mock-admitted'
      const known = (() => {
        try {
          return window.sessionStorage.getItem(key) === '1'
        } catch {
          return false
        }
      })()
      this.later(known ? 600 : 3000, () => {
        if ((window as any).__mockStayWaiting) return
        this.admitSelf()
      })
      return
    }
    this.enterRoom()
  }

  /** The teacher said yes: the SDK joins by itself and emits roomJoined. */
  admitSelf() {
    if (this.self.roomState !== 'waitlisted') return
    this.self.waitlistStatus = 'accepted'
    try {
      window.sessionStorage.setItem('mock-admitted', '1')
    } catch {
      /* storage blocked */
    }
    this.enterRoom()
  }

  denySelf() {
    if (this.self.roomState !== 'waitlisted') return
    this.self.waitlistStatus = 'rejected'
    void this.leave('rejected')
  }

  private exposeWaiting() {
    const room = this
    ;(window as any).__mockRoom = {
      room,
      admitMe: () => room.admitSelf(),
      denyMe: () => room.denySelf(),
    }
  }

  private enterRoom() {
    this.self.roomJoined = true
    this.self.roomState = 'joined'
    if (this.role === 'presenter') {
      this.addPerson('Sara Khan (co-host)', { presenter: true, video: true, audio: true })
      ;['Ayesha Malik', 'Bilal Ahmed', 'Hamza Ali', 'Zainab Raza'].forEach((n) => this.addPerson(n))
      this.later(3000, () => this.raiseHand('Ayesha Malik'))
      this.later(5000, () =>
        this.addChat('Bilal Ahmed', 'u-b', 'Assalam o alaikum sir, sound is clear.'),
      )
    } else {
      const t = this.addPerson('Mr. Adil (teacher)', {
        presenter: true,
        video: true,
        audio: true,
        ...(this.hostId ? { appUserId: String(this.hostId) } : {}),
      })
      t.isHost = true
      ;['Bilal Ahmed', 'Hamza Ali'].forEach((n) => this.addPerson(n))
      this.later(4000, () =>
        this.addChat('Mr. Adil (teacher)', 'u-t', 'Welcome everyone. We start in a minute.'),
      )
    }
    this.self.emit('roomJoined', { reconnected: false })
    this.expose()
    // Upload quality reports while you send media (the SDK sends them every few seconds)
    this.timers.push(
      window.setInterval(() => {
        if (this.self.videoEnabled) this.score(9, 'video')
        if (this.self.audioEnabled) this.score(10, 'audio')
      }, 3000),
    )
  }

  score(n: number, kind = 'video') {
    this.self.emit('mediaScoreUpdate', {
      kind,
      isScreenshare: false,
      score: n,
      participantId: this.self.id,
      scoreStats: {},
    })
  }

  async leave(state = 'left') {
    this.timers.forEach((t) => {
      window.clearTimeout(t)
      window.clearInterval(t)
    })
    this.self.roomJoined = false
    this.self.roomState = state
    this.self.emit('roomLeft', { state })
  }

  waitlist(name: string, appUserId?: string, userId?: string) {
    const p = new MockParticipant(this, {
      id: `p${this.nextId++}`,
      name,
      ...(appUserId ? { appUserId } : {}),
      ...(userId ? { userId } : {}),
    })
    this.participants.waitlisted.add(p)
    return p.id
  }

  /** Test helpers (window.__mockRoom) */
  raiseHand(name = 'Hamza Ali') {
    let p = this.participants.joined.toArray().find((x) => x.name === name)
    if (!p) p = this.addPerson(name)
    p.setStageStatus('REQUESTED_TO_JOIN_STAGE')
    this.requests = [...this.requests, { displayName: p.name, userId: p.userId, peerId: p.id }]
    this.stage.emit('stageAccessRequestUpdate', this.requests)
    this.stage.emit('newStageRequest', { count: this.requests.length })
  }

  private expose() {
    const room = this
    ;(window as any).__mockRoom = {
      room,
      raiseHand: (name?: string) => room.raiseHand(name),
      chat: (name: string, text: string) => room.addChat(name, `u-${name}`, text),
      reconnect: () => {
        room.meta.socketState = { state: 'reconnecting' }
        room.meta.emit('socketConnectionUpdate', {
          state: 'reconnecting',
          reconnected: false,
          reconnectionAttempt: 1,
        })
        room.later(3000, () => {
          room.meta.socketState = { state: 'connected' }
          room.meta.emit('socketConnectionUpdate', {
            state: 'connected',
            reconnected: true,
            reconnectionAttempt: 1,
          })
          room.self.emit('roomJoined', { reconnected: true })
        })
      },
      drop: () => {
        room.meta.socketState = { state: 'failed' }
        room.meta.emit('socketConnectionUpdate', {
          state: 'failed',
          reconnected: false,
          reconnectionAttempt: 5,
        })
        void room.leave('disconnected')
      },
      endClass: () => {
        room.participants.emit('broadcastedMessage', {
          type: MSG_CLASS_ENDED,
          payload: {},
          peerId: room.teacherPeerId(),
          timestamp: Date.now(),
        })
        void room.leave('kicked')
      },
      kickMe: (): void => void room.leave('kicked'),
      toggleWhiteboard: () => {
        const b = room.plugins.all.toArray()[0] as MockPlugin
        const by = room.role === 'presenter' ? room.self.id : room.teacherPeerId()
        b.setActive(!b.active, by)
      },
      /** A student opens the board from the browser console */
      studentOpensBoard: () => {
        const b = room.plugins.all.toArray()[0] as MockPlugin
        const s = room.participants.joined.toArray().find((p) => p.presetName === 'webinar_viewer')
        b.setActive(true, s?.id ?? 'x')
      },
      waitlist: (name = 'Usman Tariq', appUserId?: string) => room.waitlist(name, appUserId),
      waitlistMany: (n: number) => {
        for (let i = 0; i < n; i++) room.waitlist(`Waiting ${String(room.nextId).padStart(3, '0')}`)
      },
      /** A student in the class drops and comes back through the waiting room */
      rejoinThroughWaiting: (name: string) => {
        const p = room.participants.joined.toArray().find((x) => x.name === name)
        if (!p) return null
        room.participants.joined.delete(p.id)
        return room.waitlist(p.name, p.customParticipantId, p.userId)
      },
      get admitted() {
        return room.admittedLog
      },
      get denied() {
        return room.deniedLog
      },
      shareScreen: () => {
        const t = room.participants.joined
          .toArray()
          .find((p) => p.presetName === 'webinar_presenter')
        if (!t) return
        t.setScreen(!t.screenShareEnabled)
      },
      /** n students join; with spreadMs > 0 they arrive one by one over that time */
      addMany: (n: number, spreadMs = 0) => {
        const add = () => room.addPerson(`Student ${String(room.nextId).padStart(4, '0')}`)
        if (!spreadMs) {
          for (let i = 0; i < n; i++) add()
          return
        }
        for (let i = 0; i < n; i++) room.later(Math.round((i * spreadMs) / n), add)
      },
      removeMany: (n: number) => {
        const viewers = room.participants.joined
          .toArray()
          .filter((p) => p.presetName === 'webinar_viewer')
          .slice(-n)
        viewers.forEach((p) => room.participants.joined.delete(p.id))
      },
      chatBurst: (n: number, everyMs = 0) => {
        const names = ['Bilal Ahmed', 'Hamza Ali', 'Ayesha Malik', 'Zainab Raza']
        for (let i = 0; i < n; i++) {
          const send = () =>
            room.addChat(
              names[i % names.length],
              `u-${names[i % names.length]}`,
              `Message ${i + 1}`,
            )
          if (everyMs) room.later(i * everyMs, send)
          else send()
        }
      },
      speakerChurn: (n: number, everyMs = 80) => {
        const ids = [
          room.self.id,
          ...room.participants.joined
            .toArray()
            .filter(
              (p) => p.presetName.startsWith('webinar_presenter') || p.stageStatus === 'ON_STAGE',
            )
            .map((p) => p.id),
        ]
        for (let i = 0; i < n; i++)
          room.later(i * everyMs, () => {
            const peerId = ids[i % ids.length]
            room.participants.lastActiveSpeaker = peerId
            room.participants.emit('activeSpeaker', { peerId, volume: 60 })
          })
      },
      score: (n: number, kind = 'video') => room.score(n, kind),
      plugDevice: () => {
        const d = {
          deviceId: `cam-${room.self.extraDevices.length + 2}`,
          kind: 'videoinput',
          label: `USB camera ${room.self.extraDevices.length + 1}`,
          groupId: '',
        }
        room.self.extraDevices.push(d)
        room.self.emit('deviceListUpdate', { added: [d], removed: [], devices: [d] })
      },
      get sent() {
        return room.sent
      },
      grant: () => room.grantSelf(),
      moveBubble: (x: number, y: number, slot: 'host' | 'coHost' = 'host') =>
        room.teacherStage({
          ...room.stageState,
          [`${slot}X`]: x,
          [`${slot}Y`]: y,
          top: slot,
          part: slot,
        }),
      stageImage: (image = '') => room.teacherStage({ ...room.stageState, image, part: 'image' }),
      /** A student (not a teacher) sends a fake class message ("class ended", stage state) */
      spoof: (type = MSG_CLASS_ENDED, payload: any = {}) => {
        const s = room.participants.joined.toArray().find((p) => p.presetName === 'webinar_viewer')
        room.participants.emit('broadcastedMessage', {
          type,
          payload: { userId: room.self.userId, ...payload },
          peerId: s?.id ?? 'x',
          timestamp: Date.now(),
        })
      },
      deny: () => {
        room.stage.emit('stageRequestRejected')
        room.self.setStage('OFF_STAGE')
      },
      coHostJoins: (video = true) =>
        room.addPerson('Sara Khan (co-host)', { presenter: true, video, audio: true }),
      camera: (name: string, on = true) =>
        room.participants.joined
          .toArray()
          .find((p) => p.name === name)
          ?.setVideo(on),
      /** Someone's mic on or off (their sound plays through the room's <audio> elements) */
      mic: (name: string, on = true) =>
        room.participants.joined
          .toArray()
          .find((p) => p.name === name)
          ?.setAudio(on),
      mediaError: (kind = 'video') =>
        room.self.emit('mediaPermissionError', { message: 'DENIED', kind, constraints: {} }),
    }
  }
}

type StageMessage = {
  hostX: number
  hostY: number
  coHostX: number
  coHostY: number
  image: string
  top?: 'host' | 'coHost'
  /** Which part changed (see Stage/stageMessage); '' or missing: all of it */
  part?: 'host' | 'coHost' | 'image' | ''
}

type MockOptions = {
  audio?: boolean
  video?: boolean
  /** Your app user id (the host's, when you are the host) */
  appUserId?: number
  hostId?: number | null
  /** The class's stage image (the simulated teacher shows it) */
  stageImage?: string | null
}

export const createMockMeeting = (
  role: RoomRole,
  me: { id: number; name: string },
  room: { hostId: number | null; stageImage: string | null },
  devices: { audio?: boolean; video?: boolean },
) =>
  new MockMeeting(role, me.name, {
    ...devices,
    appUserId: me.id,
    hostId: room.hostId,
    stageImage: room.stageImage,
  })
