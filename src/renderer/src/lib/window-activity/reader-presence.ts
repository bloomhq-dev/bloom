import { useSyncExternalStore } from 'react'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'
import { createListenerSet } from '#shared/collections/listener-set'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { onWindowActiveChange, readWindowActive } from './use-window-active'

/** Without pointer, key or scroll for this long, the person has walked away from the screen. */
export const READER_IDLE_MS = 2 * 60_000
/** Input this window cannot hear, in a web page inside it, is asked for again after this long. */
const RECHECK_MS = 15_000

export type ReaderPresence = {
  /** Works in Bloom: its window is in front, and it was used a moment ago. */
  present: boolean
  /** Counts up each time the person went away, also when they were back before anyone looked. */
  absences: number
}

type PresenceSource = {
  readActive: () => boolean | null
  onActive: (changed: () => void) => () => void
  onInput: (input: () => void) => () => void
  /** False while the computer was used within `seconds`; undefined where nobody can tell. */
  readAway: (seconds: number) => Promise<boolean | undefined>
}

/** One clock for every chat of the window: input only notes the time, so a moving pointer costs nothing. */
export function createReaderPresence(source: PresenceSource): {
  read: () => ReaderPresence
  subscribe: (listener: () => void) => () => void
} {
  const changes = createListenerSet()
  let active = false
  let idle = false
  let lastInput = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let started = false
  let now: ReaderPresence = { present: false, absences: 0 }

  const publish = (missed = false): void => {
    const present = active && !idle
    if (present === now.present && !missed) {
      return
    }
    now = { present, absences: now.absences + (missed || !present ? 1 : 0) }
    changes.notify()
  }
  const arm = (ms: number): void => {
    clearTimeout(timer)
    timer = setTimeout(check, ms)
  }
  const check = (): void => {
    const left = lastInput + READER_IDLE_MS - Date.now()
    if (!active || idle) {
      return
    }
    if (left > 0) {
      arm(left)
      return
    }
    const asked = lastInput
    void source
      .readAway(READER_IDLE_MS / 1000)
      .catch(() => undefined)
      .then((away) => {
        if (!active || idle || lastInput !== asked) {
          return
        }
        if (away === false) {
          arm(RECHECK_MS)
          return
        }
        idle = true
        publish()
      })
  }
  const activeChanged = (): void => {
    const next = source.readActive() === true
    if (next === active) {
      return
    }
    active = next
    idle = false
    lastInput = Date.now()
    publish()
    if (active) {
      arm(READER_IDLE_MS)
    } else {
      clearTimeout(timer)
    }
  }
  const input = (): void => {
    if (!active) {
      return
    }
    const at = Date.now()
    // Asleep, no timer ran: the first touch is then the only sign that they were away.
    const missed = !idle && at - lastInput >= READER_IDLE_MS
    lastInput = at
    if (idle || missed) {
      idle = false
      publish(missed)
      arm(READER_IDLE_MS)
    }
  }
  const start = (): void => {
    if (started) {
      return
    }
    started = true
    source.onActive(activeChanged)
    source.onInput(input)
    activeChanged()
  }
  return {
    read: () => now,
    subscribe: (listener) => {
      start()
      return changes.subscribe(listener)
    }
  }
}

const INPUTS = ['pointerdown', 'pointermove', 'wheel', 'touchmove'] as const

const presence = createReaderPresence({
  readActive: readWindowActive,
  onActive: onWindowActiveChange,
  onInput: (input) => {
    const trusted = (event: Event): void => {
      if (event.isTrusted) {
        input()
      }
    }
    for (const name of INPUTS) {
      window.addEventListener(name, trusted, { passive: true, capture: true })
    }
    // Terminals stop the keys they handle before those reach the window.
    addAppKeyListener('keydown', trusted)
    return () => {
      for (const name of INPUTS) {
        window.removeEventListener(name, trusted, { capture: true })
      }
      removeAppKeyListener('keydown', trusted)
    }
  },
  readAway: async (seconds) => window.api?.notifications?.getDesktopAwayState?.(seconds)
})

const AWAY: ReaderPresence = { present: false, absences: 0 }

/** Whether the person works in Bloom now. Also true while they type in a neighbour of this chat. */
export function useReaderPresence(enabled: boolean): ReaderPresence {
  return useSyncExternalStore(
    enabled ? presence.subscribe : subscribeToNothing,
    enabled ? presence.read : () => AWAY,
    () => AWAY
  )
}
