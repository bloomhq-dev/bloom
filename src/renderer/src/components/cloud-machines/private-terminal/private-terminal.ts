// What the window knows of the private terminal: where it is open and how its command went, never what it shows.
// It stands outside the card, which a chat takes off the page while a bot writes on.
import { useSyncExternalStore } from 'react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import type { ClaudeTokenStep } from '#shared/cloud-machines/private-terminal'

/** Out of sight this long, it closes by itself. */
const CLOSES_AFTER_MS = 10 * 60_000

type PrivateTerminal = {
  /** The card or page it is open in; null while there is none. */
  place: string | null
  step: ClaudeTokenStep
  /** Counts the commands, so the screen starts each of them once. */
  run: number
  phase: 'running' | 'well' | 'failed'
  why: string | null
  /** The steps whose command ended well. */
  done: readonly ClaudeTokenStep[]
  /** Counts how often a token arrived, and whether the last took the place of another. */
  ends: number
  replaced: boolean
}

let state: PrivateTerminal = {
  place: null,
  step: 'make',
  run: 0,
  phase: 'well',
  why: null,
  done: [],
  ends: 0,
  replaced: false
}
const listeners = new Set<() => void>()
const onClose = new Set<() => void>()
let idle: ReturnType<typeof setTimeout> | null = null

function change(next: Partial<PrivateTerminal>): void {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const read = (): PrivateTerminal => state

export const usePrivateTerminal = (): PrivateTerminal => useSyncExternalStore(subscribe, read)
export const isPrivateTerminalAt = (place: string): boolean => state.place === place

/** Only where the commands would run on the computer the person sits at. */
export const canRunPrivately = (): boolean =>
  !isPairedWebClientWindow() && window.api.privateTerminal !== undefined

export function runPrivately(place: string, step: ClaudeTokenStep): void {
  if (state.place !== null && state.phase === 'running') {
    return
  }
  if (state.place !== place) {
    closePrivateTerminal()
  }
  change({
    place,
    step,
    run: state.run + 1,
    phase: 'running',
    why: null,
    done: state.done.filter((each) => each !== step)
  })
}

export function privateCommandEnded(run: number, well: boolean, why: string | null = null): void {
  if (run === state.run && state.place !== null) {
    change({
      phase: well ? 'well' : 'failed',
      why,
      done: well ? [...state.done, state.step] : state.done
    })
  }
}

export function closePrivateTerminal(): void {
  if (state.place !== null) {
    onClose.forEach((listener) => listener())
    void window.api.privateTerminal?.close()
    change({ place: null })
  }
}

export function whenPrivateTerminalCloses(listener: () => void): void {
  onClose.add(listener)
}

/** InstaBox has the token: nothing of the way there stays. */
export function endPrivateSteps(replaced: boolean): void {
  closePrivateTerminal()
  change({ done: [], ends: state.ends + 1, replaced })
}

/** For as long as it is on the page. */
export function keepPrivateTerminal(): () => void {
  if (idle) {
    clearTimeout(idle)
  }
  return () => {
    idle = setTimeout(closePrivateTerminal, CLOSES_AFTER_MS)
  }
}
