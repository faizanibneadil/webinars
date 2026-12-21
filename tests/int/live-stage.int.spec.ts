import { getPayload, type Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { AllowControls } from '@/components/LiveRoom/People/AllowControls'
import { StageControls } from '@/components/LiveRoom/People/StageControls'
import { readSavedBubble, saveBubble } from '@/components/LiveRoom/Stage/bubbleMemory'
import { bubbleAt, readBubble, samePlace } from '@/components/LiveRoom/Stage/bubblePosition'
import { featuredPresenter } from '@/components/LiveRoom/Stage/featuredPresenter'
import type { Person } from '@/components/LiveRoom/people'
import { PRESETS_VERSION, presetDefinitions, presetFor } from '@/lib/realtimekit/presets'
import { setStageImage } from '@/services/liveClass/setStageImage'
import { stageImageUrl } from '@/services/liveClass/stageImageUrl'
import type { User } from '@/payload-types'

// The live class stage: students only speak (presets), the image an empty stage shows (saved
// on the class), which teacher's camera is on stage, and where the camera bubble sits.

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

  it('shows the teacher who shares, else the host, else a teacher with the camera on', () => {
    const sharing = { ...coHost, screen: true }
    expect(featuredPresenter([host, sharing, student], 7, sharing)).toBe(sharing)
    expect(featuredPresenter([host, coHost, student], 7, null)).toBe(host)
    expect(featuredPresenter([coHost, student], 7, null)).toBe(coHost)
    expect(featuredPresenter([student], 7, null)).toBeNull()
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
  it('treats a click without a move, or an arrow key at the edge, as the same place', () => {
    expect(samePlace({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe(true)
    expect(samePlace({ x: 40, y: 60 }, { x: 40.6, y: 59.5 })).toBe(true)
    expect(samePlace({ x: 40, y: 60 }, { x: 45, y: 60 })).toBe(false)
  })
})

describe('remembered bubble spot (teacher reload)', () => {
  const memoryStore = () => {
    const data = new Map<string, string>()
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string): void => void data.set(k, v),
    }
  }

  it('gives back the last spot per class, and nothing for a class never moved', () => {
    const store = memoryStore()
    saveBubble(7, { x: 0, y: 0 }, store)
    saveBubble(8, { x: 30, y: 70 }, store)
    expect(readSavedBubble(7, store)).toEqual({ x: 0, y: 0 })
    expect(readSavedBubble(8, store)).toEqual({ x: 30, y: 70 })
    expect(readSavedBubble(9, store)).toBeNull()
  })

  it('ignores broken or missing storage', () => {
    const store = memoryStore()
    store.setItem('stage-bubble:7', 'not json')
    expect(readSavedBubble(7, store)).toBeNull()
    store.setItem('stage-bubble:7', '{"x":"a","y":1}')
    expect(readSavedBubble(7, store)).toBeNull()
    expect(readSavedBubble(7, null)).toBeNull()
    const full = {
      getItem: (): null => null,
      setItem: (): void => {
        throw new Error('full')
      },
    }
    expect(() => saveBubble(7, { x: 1, y: 1 }, full)).not.toThrow()
  })
})
