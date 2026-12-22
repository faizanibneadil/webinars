import { getPayload, type Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { AllowControls } from '@/components/LiveRoom/People/AllowControls'
import { StageControls } from '@/components/LiveRoom/People/StageControls'
import { readSavedBubbles, saveBubbles } from '@/components/LiveRoom/Stage/bubbleMemory'
import {
  bubbleAt,
  flatBubbles,
  readBubble,
  readBubbles,
  samePlace,
} from '@/components/LiveRoom/Stage/bubblePosition'
import { stageCameras } from '@/components/LiveRoom/Stage/stageCameras'
import {
  type StageState,
  applyStageMessage,
  stageMessage,
} from '@/components/LiveRoom/Stage/stageMessage'
import type { Person } from '@/components/LiveRoom/people'
import { PRESETS_VERSION, presetDefinitions, presetFor } from '@/lib/realtimekit/presets'
import { setStageImage } from '@/services/liveClass/setStageImage'
import { stageImageUrl } from '@/services/liveClass/stageImageUrl'
import type { User } from '@/payload-types'

// The live class stage: students only speak (presets), the image an empty stage shows (saved
// on the class), which teachers' cameras are on stage, and where the camera bubbles sit.

const prefix = `stage_${Date.now()}_`
let payload: Payload
const users: number[] = []
const webinars: number[] = []
const media: number[] = []

// A 1x1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const makeUser = async (name: string, data: Record<string, unknown> = {}) => {
  const user = await payload.create({
    collection: 'users',
    data: { username: prefix + name, password: 'password123', name, ...data } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  users.push(user.id)
  return user as User
}

const makeImage = async (
  owner: User,
  extra: Record<string, unknown> = {},
  mimetype = 'image/png',
) => {
  const doc = await payload.create({
    collection: 'media',
    data: { alt: 'stage', isPublic: true, owner: owner.id, ...extra } as never,
    file: {
      data: mimetype.startsWith('image/') ? PNG : Buffer.from('not an image'),
      mimetype,
      name: `${prefix}${Math.random().toString(36).slice(2)}.${mimetype.split('/')[1]}`,
      size: PNG.length,
    },
    overrideAccess: true,
  })
  media.push(doc.id)
  return doc
}

const reqAs = (user: User) =>
  ({ payload, user: { ...user, collection: 'users' }, context: {} }) as unknown as PayloadRequest

let host: User
let student: User
let classId: number
let thumbUrl: string | null

beforeAll(async () => {
  payload = await getPayload({ config })
  host = await makeUser('host', { role: 'teacher' })
  student = await makeUser('student')
  const thumb = await makeImage(host)
  thumbUrl = thumb.url ?? null
  const w = await payload.create({
    collection: 'webinars',
    data: {
      title: `${prefix}class`,
      duration: 60,
      startTime: new Date(Date.now() + 3600_000).toISOString(),
      status: 'draft',
      accessMode: 'all',
      host: host.id,
      thumbnail: thumb.id,
    } as never,
    overrideAccess: true,
  })
  webinars.push(w.id)
  classId = w.id
})

afterAll(async () => {
  if (webinars.length)
    await payload.delete({
      collection: 'webinars',
      where: { id: { in: webinars } },
      overrideAccess: true,
    })
  if (media.length)
    await payload.delete({
      collection: 'media',
      where: { id: { in: media } },
      overrideAccess: true,
    })
  if (users.length)
    await payload.delete({
      collection: 'users',
      where: { id: { in: users } },
      overrideAccess: true,
    })
})

describe('student presets', () => {
  const byName = Object.fromEntries(presetDefinitions.map((p) => [p.name, p]))

  it('lets students ask for the mic but never send video or a screen', () => {
    for (const name of ['webinar_viewer', 'webinar_viewer_nochat']) {
      const media = byName[name].permissions.media
      expect(media.audio.can_produce).toBe('CAN_REQUEST')
      expect(media.video.can_produce).toBe('NOT_ALLOWED')
      expect(media.screenshare.can_produce).toBe('NOT_ALLOWED')
    }
    expect(presetFor('viewer', { chat: false })).toBe('webinar_viewer_nochat')
  })

  it('keeps camera and screen for teachers', () => {
    for (const name of ['webinar_presenter', 'webinar_presenter_noboard']) {
      const media = byName[name].permissions.media
      expect(media.video.can_produce).toBe('ALLOWED')
      expect(media.screenshare.can_produce).toBe('ALLOWED')
    }
  })

  it('has a new presets version, so live apps get the change', () => {
    expect(PRESETS_VERSION).not.toBe('2026-12-18.admit')
  })
})

describe('letting a student speak', () => {
  const noop = (): void => undefined

  it('has one choice, the mic: no camera options for a raised hand or a student on stage', () => {
    const hand = renderToStaticMarkup(
      createElement(AllowControls, {
        who: { userId: 'u', peerId: 'p', name: 'Ali' },
        busy: false,
        onAllow: noop,
        onDecline: noop,
      }),
    )
    expect(hand).toContain('Let speak')
    expect(hand).not.toContain('<select')
    expect(hand).not.toMatch(/camera/i)
    const onStage = renderToStaticMarkup(
      createElement(StageControls, {
        p: person({ presenter: false, name: 'Ali' }),
        busy: null,
        onMute: noop,
        onRemoveFromStage: noop,
      }),
    )
    expect(onStage).toContain('Mute')
    expect(onStage).not.toMatch(/camera|<select/i)
  })
})

describe('stage image', () => {
  it('shows the class thumbnail until a teacher picks an image', async () => {
    const w = await payload.findByID({
      collection: 'webinars',
      id: classId,
      depth: 0,
      overrideAccess: true,
    })
    expect(thumbUrl).toBeTruthy()
    expect(await stageImageUrl(reqAs(host), w)).toBe(thumbUrl)
  })

  it('saves the picked image on the class and gives back its address', async () => {
    const pic = await makeImage(host)
    const res = await setStageImage(reqAs(host), classId, pic.id)
    expect(res).toEqual({ ok: true, data: { url: pic.url } })
    const w = await payload.findByID({
      collection: 'webinars',
      id: classId,
      depth: 0,
      overrideAccess: true,
    })
    expect(w.stageImage).toBe(pic.id)
    // What the room page loads after a reload
    expect(await stageImageUrl(reqAs(host), w)).toBe(pic.url)
  })

  it('goes back to the thumbnail with null, and removes the unused picked image', async () => {
    const pic = await makeImage(host)
    await setStageImage(reqAs(host), classId, pic.id)
    const res = await setStageImage(reqAs(host), classId, null)
    expect(res).toEqual({ ok: true, data: { url: thumbUrl } })
    const gone = await payload
      .findByID({ collection: 'media', id: pic.id, overrideAccess: true })
      .catch((): null => null)
    expect(gone).toBeNull()
  })

  it('keeps an image that is still another class thumbnail', async () => {
    const shared = await makeImage(host)
    const other = await payload.create({
      collection: 'webinars',
      data: {
        title: `${prefix}other`,
        duration: 60,
        startTime: new Date(Date.now() + 3600_000).toISOString(),
        status: 'draft',
        accessMode: 'all',
        host: host.id,
        thumbnail: shared.id,
      } as never,
      overrideAccess: true,
    })
    webinars.push(other.id)
    await setStageImage(reqAs(host), classId, shared.id)
    await setStageImage(reqAs(host), classId, null)
    const kept = await payload.findByID({
      collection: 'media',
      id: shared.id,
      overrideAccess: true,
    })
    expect(kept.id).toBe(shared.id)
  })

  it('refuses students, files that are not public images, and recordings', async () => {
    const pic = await makeImage(host)
    const asStudent = await setStageImage(reqAs(student), classId, pic.id)
    expect(asStudent.ok).toBe(false)
    if (asStudent.ok === false) expect(asStudent.status).toBe(403)

    const privateImg = await makeImage(host, { isPublic: false })
    const pdf = await makeImage(host, {}, 'application/pdf')
    const recording = await makeImage(host, { recordingId: `${prefix}rec` })
    for (const bad of [privateImg.id, pdf.id, recording.id, 'abc']) {
      const res = await setStageImage(reqAs(host), classId, bad)
      expect(res.ok).toBe(false)
      if (res.ok === false) expect(res.status).toBe(400)
    }
  })
})

const person = (over: Partial<Person>): Person => ({
  peerId: 'p',
  userId: 'u',
  appUserId: null,
  name: 'X',
  isSelf: false,
  presenter: true,
  audio: true,
  video: true,
  screen: false,
  stage: 'ON_STAGE',
  onStage: true,
  remote: null,
  ...over,
})

describe('camera on stage', () => {
  const host = person({ userId: 'h', appUserId: 7, name: 'Host', video: false })
  const coHost = person({ userId: 'c', appUserId: 8, name: 'Co-host' })
  const student = person({ userId: 's', appUserId: 9, presenter: false })

  const hostOn = { ...host, video: true }
  const slots = (people: Person[]) =>
    stageCameras(people, 7).map((c) => `${c.person.name}:${c.slot}`)

  it('shows host and co-host together when both cameras are on, host in the host spot', () => {
    expect(slots([coHost, hostOn, student])).toEqual(['Host:host', 'Co-host:coHost'])
  })
  it('shows only the camera that is on', () => {
    expect(slots([hostOn, { ...coHost, video: false }])).toEqual(['Host:host'])
    // Host camera off: the co-host stays in the co-host spot, so nothing jumps
    expect(slots([host, coHost, student])).toEqual(['Co-host:coHost'])
  })
  it('shows no camera when both are off (the stage image instead), and never a student', () => {
    expect(slots([host, { ...coHost, video: false }, student])).toEqual([])
    expect(slots([{ ...student, video: true }])).toEqual([])
  })
  it('lets two co-hosts share both spots while the host is away, at most two cameras', () => {
    const other = person({ userId: 'o', appUserId: 10, name: 'Other' })
    expect(slots([coHost, other])).toEqual(['Co-host:host', 'Other:coHost'])
    expect(slots([hostOn, coHost, other])).toEqual(['Host:host', 'Co-host:coHost'])
  })
  it('picks co-hosts by account, not by display name', () => {
    const zed = person({ userId: 'z', appUserId: 3, name: 'Zed' })
    expect(slots([hostOn, coHost, zed])).toEqual(['Host:host', 'Zed:coHost'])
  })
  it('keeps a camera that is already on the stage in its spot', () => {
    const early = person({ userId: 'e', appUserId: 20, name: 'Early' })
    const zed = person({ userId: 'z', appUserId: 3, name: 'Zed' })
    const names = (cams: ReturnType<typeof stageCameras>) =>
      cams.map((c) => `${c.person.name}:${c.slot}`)
    // A third teacher turning the camera on does not push the shown co-host off
    const withEarly = stageCameras([hostOn, early], 7)
    expect(names(stageCameras([hostOn, early, zed], 7, withEarly))).toEqual([
      'Host:host',
      'Early:coHost',
    ])
    // Host away: the co-host on the right stays right when another co-host arrives
    const alone = stageCameras([early], 7)
    expect(names(alone)).toEqual(['Early:coHost'])
    expect(names(stageCameras([early, zed], 7, alone))).toEqual(['Zed:host', 'Early:coHost'])
    // And stays where it is when the other one leaves
    const both = stageCameras([early, zed], 7, alone)
    expect(names(stageCameras([zed], 7, both))).toEqual(['Zed:host'])
  })
})

describe('stage messages between teachers', () => {
  const start: StageState = {
    bubbles: { host: { x: 0, y: 100 }, coHost: { x: 100, y: 100 } },
    image: null,
    top: 'coHost',
  }

  it('takes only the moved bubble, so two teachers moving at once both keep their move', () => {
    // The host moved the host bubble here; the co-host's message, sent before it arrived,
    // still carries the old host spot
    const here = { ...start, bubbles: { ...start.bubbles, host: { x: 40, y: 40 } } }
    const coHostMoved = { ...start, bubbles: { ...start.bubbles, coHost: { x: 60, y: 10 } } }
    const next = applyStageMessage(here, stageMessage({ ...coHostMoved, top: 'coHost' }, 'coHost'))
    expect(next?.bubbles).toEqual({ host: { x: 40, y: 40 }, coHost: { x: 60, y: 10 } })
  })
  it('draws the bubble moved last above the other', () => {
    const moved = { ...start, bubbles: { ...start.bubbles, host: { x: 100, y: 100 } } }
    expect(applyStageMessage(start, stageMessage({ ...moved, top: 'host' }, 'host'))?.top).toBe(
      'host',
    )
  })
  it('takes only the image from an image change, and everything from a full answer', () => {
    const here = { ...start, bubbles: { ...start.bubbles, host: { x: 40, y: 40 } } }
    const img = applyStageMessage(here, stageMessage({ ...start, image: '/api/media/file/a.png' }, 'image'))
    expect(img).toEqual({ ...here, image: '/api/media/file/a.png' })
    const full = { ...start, top: 'host' as const, image: '/api/media/file/b.png' }
    expect(applyStageMessage(here, stageMessage(full, ''))).toEqual(full)
  })
  it('reads a message from a tab without parts as the whole stage, and refuses bad values', () => {
    const { part: _part, top: _top, ...old } = stageMessage(start, '')
    expect(applyStageMessage(start, old)).toEqual(start)
    expect(applyStageMessage(start, { ...stageMessage(start, ''), image: 'https://x.test/a.png' })).toBeNull()
    expect(applyStageMessage(start, { part: 'host', hostX: 'a', hostY: 1 })).toBeNull()
  })
})

describe('camera bubble position', () => {
  const box = { left: 100, top: 50, width: 1000, height: 600 }

  it('turns a point on the stage into 0-100 across the room the bubble has', () => {
    // margin 60: the centre can go from 160 to 1040 across, 110 to 590 down
    expect(bubbleAt(160, 110, box, 60)).toEqual({ x: 0, y: 0 })
    expect(bubbleAt(1040, 590, box, 60)).toEqual({ x: 100, y: 100 })
    expect(bubbleAt(600, 350, box, 60)).toEqual({ x: 50, y: 50 })
    // Dragged past the edge: stays on the stage
    expect(bubbleAt(-500, 2000, box, 60)).toEqual({ x: 0, y: 100 })
  })

  it('reads only real numbers from a message, kept on the stage', () => {
    expect(readBubble(20, 80)).toEqual({ x: 20, y: 80 })
    expect(readBubble(-5, 140)).toEqual({ x: 0, y: 100 })
    expect(readBubble('20', 80)).toBeNull()
    expect(readBubble(Number.NaN, 1)).toBeNull()
  })
  it('carries both spots as plain numbers and reads them back', () => {
    const both = { host: { x: 0, y: 100 }, coHost: { x: 70, y: 20 } }
    expect(flatBubbles(both)).toEqual({ hostX: 0, hostY: 100, coHostX: 70, coHostY: 20 })
    expect(readBubbles({ ...flatBubbles(both), image: '' })).toEqual(both)
    // A message from before (one bubble) or with a spot missing is not used
    expect(readBubbles({ x: 10, y: 10 })).toBeNull()
    expect(readBubbles({ hostX: 1, hostY: 1, coHostX: 2 })).toBeNull()
    expect(readBubbles(null)).toBeNull()
  })
  it('treats a click without a move, or an arrow key at the edge, as the same place', () => {
    expect(samePlace({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe(true)
    expect(samePlace({ x: 40, y: 60 }, { x: 40.6, y: 59.5 })).toBe(true)
    expect(samePlace({ x: 40, y: 60 }, { x: 45, y: 60 })).toBe(false)
  })
})

describe('remembered bubble spots (teacher reload)', () => {
  const memoryStore = () => {
    const data = new Map<string, string>()
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string): void => void data.set(k, v),
    }
  }

  it('gives back the last spots per class, and nothing for a class never moved', () => {
    const store = memoryStore()
    const a = { host: { x: 0, y: 0 }, coHost: { x: 100, y: 100 } }
    const b = { host: { x: 30, y: 70 }, coHost: { x: 60, y: 10 } }
    saveBubbles(7, a, store)
    saveBubbles(8, b, store)
    expect(readSavedBubbles(7, store)).toEqual(a)
    expect(readSavedBubbles(8, store)).toEqual(b)
    expect(readSavedBubbles(9, store)).toBeNull()
  })

  it('ignores broken or missing storage', () => {
    const store = memoryStore()
    store.setItem('stage-bubble:7', 'not json')
    expect(readSavedBubbles(7, store)).toBeNull()
    store.setItem('stage-bubble:7', '{"hostX":"a","hostY":1,"coHostX":1,"coHostY":1}')
    expect(readSavedBubbles(7, store)).toBeNull()
    // Saved by the one-bubble stage before: starts from the default spots
    store.setItem('stage-bubble:7', '{"x":10,"y":10}')
    expect(readSavedBubbles(7, store)).toBeNull()
    expect(readSavedBubbles(7, null)).toBeNull()
    const full = {
      getItem: (): null => null,
      setItem: (): void => {
        throw new Error('full')
      },
    }
    const spots = { host: { x: 1, y: 1 }, coHost: { x: 2, y: 2 } }
    expect(() => saveBubbles(7, spots, full)).not.toThrow()
  })
})
