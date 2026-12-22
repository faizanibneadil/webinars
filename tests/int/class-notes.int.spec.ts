import config from '@/payload.config'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createNoteStore } from '@/components/LiveRoom/Notes/noteStore'
import { ApiError } from '@/lib/actionResult'
import { NOTE_MAX_LENGTH } from '@/lib/noteRules'

import { actAs } from '../helpers/nextHeaders'
import { destroyAs, trashAs } from '../helpers/trash'

// Students' private class notes: who may read and write them, and the autosave.

vi.mock('next/headers', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)
vi.mock('next/headers.js', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)

const { loadNote, saveNote } = await import('@/actions/notes')

describe('class notes on the server', () => {
  const prefix = `cn_${Date.now()}_`
  let payload: Payload
  const users: number[] = []
  const webinars: number[] = []

  const makeUser = async (name: string, data: Record<string, unknown> = {}) => {
    const user = await payload.create({
      collection: 'users',
      data: { username: prefix + name, password: 'password123', name, ...data } as never,
      overrideAccess: true,
      context: { allowRoleChange: true },
    })
    users.push(user.id)
    const { token } = await payload.login({
      collection: 'users',
      data: { username: user.username!, password: 'password123' },
    })
    return { user, token: token! }
  }
  type Person = Awaited<ReturnType<typeof makeUser>>
  let admin: Person, teacher: Person, student: Person, classmate: Person

  const makeClass = async (extra: Record<string, unknown> = {}) => {
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: `${prefix}class`,
        duration: 60,
        startTime: new Date().toISOString(),
        status: 'live',
        accessMode: 'all',
        host: teacher.user.id,
        ...extra,
      } as never,
      overrideAccess: true,
    })
    webinars.push(w.id)
    return w.id
  }
  const notesOf = (webinar: number) =>
    payload.find({
      collection: 'class-notes',
      where: { webinar: { equals: webinar } },
      overrideAccess: true,
      depth: 0,
    })

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await makeUser('admin', { role: 'admin' })
    teacher = await makeUser('teacher', { role: 'teacher', teacherStatus: 'approved' })
    student = await makeUser('student')
    classmate = await makeUser('classmate')
  })

  afterAll(async () => {
    actAs(null)
    for (const id of webinars)
      await payload.delete({ collection: 'webinars', id, overrideAccess: true }).catch((): null => null)
    for (const id of users)
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch((): null => null)
  })

  it('keeps one note per student and class, and gives it back', async () => {
    const id = await makeClass()
    actAs(student.token)
    expect(await loadNote(id)).toEqual({ ok: true, data: { text: '' } })
    expect(await saveNote(id, 'x = 2')).toEqual({ ok: true, data: null })
    expect(await saveNote(id, 'x = 2\ny = 3')).toEqual({ ok: true, data: null })
    expect(await loadNote(id)).toEqual({ ok: true, data: { text: 'x = 2\ny = 3' } })
    expect((await notesOf(id)).totalDocs).toBe(1)
  })

  it('shows a note to nobody else: not a classmate, the teacher or an admin', async () => {
    const id = await makeClass()
    actAs(student.token)
    await saveNote(id, 'private')
    for (const person of [classmate, teacher, admin]) {
      actAs(person.token)
      expect(await loadNote(id)).toEqual({ ok: true, data: { text: '' } })
      const seen = await payload.find({
        collection: 'class-notes',
        overrideAccess: false,
        user: person.user,
      })
      expect(seen.docs).toEqual([])
    }
    const own = await payload.find({
      collection: 'class-notes',
      where: { webinar: { equals: id } },
      overrideAccess: false,
      user: student.user,
    })
    expect(own.docs).toHaveLength(1)
  })

  it('cannot be written through the API, not even by an admin', async () => {
    const id = await makeClass()
    actAs(student.token)
    await saveNote(id, 'mine')
    const note = (await notesOf(id)).docs[0]
    for (const person of [student, admin]) {
      const as = { collection: 'class-notes', overrideAccess: false, user: person.user } as const
      await expect(payload.update({ ...as, id: note.id, data: { text: 'x' } })).rejects.toThrow()
      await expect(payload.delete({ ...as, id: note.id })).rejects.toThrow()
      await expect(
        payload.create({ ...as, data: { student: classmate.user.id, webinar: id } }),
      ).rejects.toThrow()
    }
  })

  it('refuses logged-out people, classes the student cannot see, and too long notes', async () => {
    const closed = await makeClass({
      accessMode: 'selected',
      selectedStudents: [classmate.user.id],
    })
    const open = await makeClass()
    actAs(null)
    expect(await saveNote(open, 'x')).toMatchObject({ ok: false, status: 401 })
    actAs(student.token)
    expect(await saveNote(closed, 'x')).toMatchObject({ ok: false, status: 403 })
    expect(await saveNote(open, 'x'.repeat(NOTE_MAX_LENGTH + 1))).toMatchObject({
      ok: false,
      status: 400,
    })
    expect((await notesOf(closed)).totalDocs + (await notesOf(open)).totalDocs).toBe(0)
  })

  it('deletes the notes with their class', async () => {
    const id = await makeClass()
    actAs(student.token)
    await saveNote(id, 'bye')
    await payload.delete({ collection: 'webinars', id, overrideAccess: true })
    expect((await notesOf(id)).totalDocs).toBe(0)
  })

  it('does not stop an admin from deleting a student who has notes', async () => {
    const id = await makeClass()
    const leaver = await makeUser('leaver')
    actAs(leaver.token)
    await saveNote(id, 'bye')
    await payload.delete({ collection: 'users', id: leaver.user.id, overrideAccess: true })
    expect((await notesOf(id)).totalDocs).toBe(0)
  })

  it('refuses to permanently delete a student with attendance, and keeps their notes', async () => {
    const id = await makeClass()
    const attendee = await makeUser('attendee')
    actAs(attendee.token)
    await saveNote(id, 'keep me')
    await payload.create({
      collection: 'attendance',
      data: { student: attendee.user.id, webinar: id, joinedAt: new Date().toISOString() },
      overrideAccess: true,
    })
    const remove = () => destroyAs(payload, admin.user, 'users', attendee.user.id)
    await trashAs(payload, admin.user, 'users', attendee.user.id)
    await expect(remove()).rejects.toThrow('permanently delete their attendance records first')
    expect((await notesOf(id)).docs).toMatchObject([{ text: 'keep me' }])

    await payload.delete({
      collection: 'attendance',
      where: { student: { equals: attendee.user.id } },
      overrideAccess: true,
    })
    await remove()
    expect((await notesOf(id)).totalDocs).toBe(0)
  })
})

describe('note autosave', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const setup = async (save: (text: string) => Promise<unknown>) => {
    const server = { load: vi.fn(async () => 'old'), save: vi.fn(save) }
    const store = createNoteStore(server)
    await store.load()
    return { store, save: server.save, load: server.load }
  }

  it('loads once, then saves a moment after typing stops', async () => {
    const { store, save, load } = await setup(async () => null)
    await store.load()
    expect(load).toHaveBeenCalledTimes(1)
    expect(store.get()).toMatchObject({ loaded: true, text: 'old', saved: true })
    store.setText('a')
    store.setText('ab')
    expect(store.get().saved).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    expect(save.mock.calls).toEqual([['ab']])
    expect(store.get().saved).toBe(true)
  })

  it('saves one at a time, and again when text was typed during a save', async () => {
    const done: (() => void)[] = []
    const { store, save } = await setup(() => new Promise<void>((resolve) => done.push(resolve)))
    store.setText('first')
    void store.flush()
    store.setText('second')
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    done[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(save.mock.calls).toEqual([['first'], ['second']])
    expect(store.get().saved).toBe(false)
    done[1]()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.get().saved).toBe(true)
  })

  it('keeps the text and tries again by itself after a failed save', async () => {
    let online = false
    const { store } = await setup(async () => {
      if (!online) throw new ApiError('Offline', 0)
    })
    store.setText('keep me')
    await vi.advanceTimersByTimeAsync(2000)
    expect(store.get()).toMatchObject({ text: 'keep me', saved: false, error: 'Offline' })
    online = true
    await vi.advanceTimersByTimeAsync(6000)
    expect(store.get()).toMatchObject({ saved: true, error: null })
  })

  it('does not retry a refused save, or any save once the page is gone', async () => {
    const refused = await setup(async () => {
      throw new ApiError('No access', 403)
    })
    refused.store.setText('x')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(refused.save).toHaveBeenCalledTimes(1)

    const gone = await setup(async () => {
      throw new ApiError('Offline', 0)
    })
    gone.store.setText('x')
    gone.store.stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(gone.save).toHaveBeenCalledTimes(1)
  })
})
