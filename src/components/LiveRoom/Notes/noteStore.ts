import { ApiError } from '@/lib/actionResult'

export type NoteState = {
  /** The saved note is fetched when the panel first opens; no typing before that */
  loaded: boolean
  text: string
  /** False while the newest text has not reached the server */
  saved: boolean
  error: string | null
}

export type NoteStore = ReturnType<typeof createNoteStore>

const SAVE_AFTER_MS = 1500
const RETRY_AFTER_MS = 5000

const messageOf = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong.'
/** Logged out, or no access to the class: the same save would only fail again */
const isRefused = (err: unknown) =>
  err instanceof ApiError && (err.status === 401 || err.status === 403)

/**
 * A student's note for one class: loads it, and saves it a moment after typing stops. It
 * lives outside the panel, so closing the panel or reconnecting never loses text. Saves run
 * one at a time, so an older text can never land on top of a newer one.
 */
export function createNoteStore(server: {
  load: () => Promise<string>
  save: (text: string) => Promise<unknown>
}) {
  let state: NoteState = { loaded: false, text: '', saved: true, error: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  let loading = false
  let saving = false
  let stopped = false
  const listeners = new Set<() => void>()

  const set = (change: Partial<NoteState>) => {
    state = { ...state, ...change }
    listeners.forEach((notify) => notify())
  }
  const saveIn = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout((): void => void flush(), ms)
  }

  const load = async () => {
    if (state.loaded || loading) return
    loading = true
    set({ error: null })
    try {
      set({ text: await server.load(), loaded: true })
    } catch (err) {
      set({ error: messageOf(err) })
    } finally {
      loading = false
    }
  }

  /** Saves now if there is anything unsaved. */
  const flush = async () => {
    clearTimeout(timer)
    if (state.saved || saving) return
    saving = true
    const { text } = state
    try {
      await server.save(text)
      saving = false
      set({ saved: state.text === text, error: null })
      // Typed during the save
      if (!state.saved) await flush()
    } catch (err) {
      saving = false
      set({ error: messageOf(err) })
      if (!stopped && !isRefused(err)) saveIn(RETRY_AFTER_MS)
    }
  }

  return {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load,
    flush,
    setText: (text: string) => {
      set({ text, saved: false })
      saveIn(SAVE_AFTER_MS)
    },
    /** The page is going away: save what is left, without retries. */
    stop: () => {
      stopped = true
      void flush()
    },
    /** Undoes stop (React runs effects twice in development) */
    start: () => {
      stopped = false
    },
  }
}
